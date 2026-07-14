package com.paradius.cli

import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import java.io.File

object DaemonLifecycle {
    
    private const val DAEMON_PORT = 8480
    private const val MAX_WAIT_MS = 10000L
    
    fun ensureRunning(): Boolean {
        val client = DaemonClient()
        
        return runBlocking {
            if (client.isRunning()) {
                client.close()
                return@runBlocking true
            }
            
            // Start daemon
            if (!startDaemon()) {
                client.close()
                return@runBlocking false
            }
            
            // Wait for daemon to be ready
            var waited = 0L
            while (waited < MAX_WAIT_MS) {
                delay(500)
                waited += 500
                if (client.isRunning()) {
                    client.close()
                    return@runBlocking true
                }
            }
            
            client.close()
            false
        }
    }
    
    private fun startDaemon(): Boolean {
        return try {
            val javaHome = System.getProperty("java.home")
            val jarPath = findJarPath()
            
            if (jarPath != null) {
                ProcessBuilder(
                    "$javaHome/bin/java",
                    "-jar", jarPath,
                    "daemon"
                ).apply {
                    inheritIO()
                    // Run in background
                    redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    redirectError(ProcessBuilder.Redirect.DISCARD)
                }.start()
            } else {
                // Development mode: use gradle
                ProcessBuilder(
                    "./gradlew", "run", "--args=daemon", "-q"
                ).apply {
                    directory(File(System.getProperty("user.dir")))
                    redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    redirectError(ProcessBuilder.Redirect.DISCARD)
                }.start()
            }
            true
        } catch (e: Exception) {
            System.err.println("Failed to start daemon: ${e.message}")
            false
        }
    }
    
    private fun findJarPath(): String? {
        val home = System.getProperty("user.home")
        val jarFile = File("$home/.paradius/paradius.jar")
        return if (jarFile.exists()) jarFile.absolutePath else null
    }
}
