package com.paradius.infra.cursor

import kotlinx.coroutines.*
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

class CursorAgent(
    private val workingDir: File,
    private val onOutput: (String) -> Unit = {}
) {
    
    suspend fun execute(
        prompt: String,
        model: String,
        timeout: Duration = 10.minutes
    ): AgentResult = withContext(Dispatchers.IO) {
        
        val processBuilder = ProcessBuilder(
            "cursor", "agent", "-p", prompt, "--model", model, "--trust"
        ).apply {
            directory(workingDir)
            redirectErrorStream(true)
            environment()["PARADIUS_SUBAGENT"] = "1"
        }
        
        val process = try {
            processBuilder.start()
        } catch (e: Exception) {
            return@withContext AgentResult.Failed(
                error = "Failed to start cursor agent: ${e.message}"
            )
        }
        
        val output = StringBuilder()
        
        // Stream output in real-time
        val outputJob = launch {
            try {
                process.inputStream.bufferedReader().useLines { lines ->
                    lines.forEach { line ->
                        output.appendLine(line)
                        onOutput(line)
                    }
                }
            } catch (e: Exception) {
                // Process might be killed
            }
        }
        
        // Wait with timeout
        val completed = try {
            process.waitFor(timeout.inWholeSeconds, TimeUnit.SECONDS)
        } catch (e: InterruptedException) {
            process.destroyForcibly()
            outputJob.cancel()
            return@withContext AgentResult.Interrupted
        }
        
        if (!completed) {
            process.destroyForcibly()
            outputJob.cancel()
            return@withContext AgentResult.Timeout
        }
        
        outputJob.join()
        
        val exitCode = process.exitValue()
        AgentResult.Completed(
            exitCode = exitCode,
            output = output.toString(),
            success = exitCode == 0
        )
    }
    
    fun cancel(process: Process) {
        if (process.isAlive) {
            process.destroyForcibly()
        }
    }
}
