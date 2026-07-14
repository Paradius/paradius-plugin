package com.paradius.cli

import com.github.ajalt.clikt.core.CliktCommand
import com.github.ajalt.clikt.core.subcommands
import com.github.ajalt.clikt.parameters.arguments.argument
import com.github.ajalt.clikt.parameters.arguments.optional
import com.github.ajalt.clikt.parameters.options.default
import com.github.ajalt.clikt.parameters.options.option
import com.github.ajalt.mordant.rendering.TextColors.*
import com.github.ajalt.mordant.rendering.TextStyles.*
import com.github.ajalt.mordant.terminal.Terminal
import kotlinx.coroutines.runBlocking
import java.io.File

class Paradius : CliktCommand(
    help = "Paradius v3 - Knowledge Operating System"
) {
    override fun run() = Unit
}

class DaemonCommand : CliktCommand(name = "daemon", help = "Start the daemon") {
    override fun run() {
        // This is handled in Main.kt
        echo("Starting daemon...")
    }
}

class StatusCommand : CliktCommand(name = "status", help = "Show daemon status") {
    private val t = Terminal()
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val status = client.status()
                t.println(bold("Paradius v${status.version}"))
                t.println("Status: ${green(status.status)}")
                t.println("Active sessions: ${cyan(status.activeSessions.toString())}")
                t.println("MuninnDB: ${if (status.muninnConnected) green("connected") else red("disconnected")}")
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
}

class SessionsCommand : CliktCommand(name = "sessions", help = "Manage sessions") {
    override fun run() = Unit
}

class ListSessionsCommand : CliktCommand(name = "list", help = "List sessions") {
    private val t = Terminal()
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val workspace = File(".").absolutePath
                val sessions = client.listSessions(workspace)
                
                if (sessions.isEmpty()) {
                    t.println(dim("No sessions found"))
                    return@runBlocking
                }
                
                sessions.forEach { session ->
                    val statusColor = when (session.status.name) {
                        "RUNNING" -> green
                        "PAUSED" -> yellow
                        "COMPLETED" -> blue
                        else -> red
                    }
                    t.println("${session.id.take(8)}  ${statusColor(session.status.name.padEnd(12))}  ${session.goal.take(50)}")
                }
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
}

class StartSessionCommand : CliktCommand(name = "start", help = "Start a new session") {
    private val t = Terminal()
    private val goal by argument(help = "Goal for the session")
    private val name by option("--name", "-n", help = "Session name")
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val workspace = File(".").absolutePath
                val session = client.startSession(workspace, goal, name)
                t.println(green("Session started: ${session.id}"))
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
}

class PauseSessionCommand : CliktCommand(name = "pause", help = "Pause a session") {
    private val t = Terminal()
    private val id by argument(help = "Session ID").optional()
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val sessionId = id ?: getActiveSessionId(client)
                if (sessionId == null) {
                    t.println(yellow("No active session to pause"))
                    return@runBlocking
                }
                client.pauseSession(sessionId)
                t.println(yellow("Session paused: $sessionId"))
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
    
    private suspend fun getActiveSessionId(client: DaemonClient): String? {
        val workspace = File(".").absolutePath
        return client.getActiveSessions(workspace).firstOrNull()?.id
    }
}

class ResumeSessionCommand : CliktCommand(name = "resume", help = "Resume a session") {
    private val t = Terminal()
    private val id by argument(help = "Session ID").optional()
    private val correction by option("--correction", "-c", help = "Correction to apply")
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val sessionId = id ?: getPausedSessionId(client)
                if (sessionId == null) {
                    t.println(yellow("No paused session to resume"))
                    return@runBlocking
                }
                client.resumeSession(sessionId, correction)
                t.println(green("Session resumed: $sessionId"))
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
    
    private suspend fun getPausedSessionId(client: DaemonClient): String? {
        val workspace = File(".").absolutePath
        return client.listSessions(workspace)
            .firstOrNull { it.status.name == "PAUSED" }?.id
    }
}

class AbortSessionCommand : CliktCommand(name = "abort", help = "Abort a session") {
    private val t = Terminal()
    private val id by argument(help = "Session ID").optional()
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val sessionId = id ?: getActiveSessionId(client)
                if (sessionId == null) {
                    t.println(yellow("No session to abort"))
                    return@runBlocking
                }
                client.abortSession(sessionId)
                t.println(red("Session aborted: $sessionId"))
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
    
    private suspend fun getActiveSessionId(client: DaemonClient): String? {
        val workspace = File(".").absolutePath
        return client.getActiveSessions(workspace).firstOrNull()?.id
    }
}

class FollowCommand : CliktCommand(name = "follow", help = "Follow active session events") {
    private val t = Terminal()
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val workspace = File(".").absolutePath
                val active = client.getActiveSessions(workspace)
                
                if (active.isEmpty()) {
                    t.println(yellow("No active sessions in this workspace"))
                    t.println(dim("Start one with: paradius session start \"your goal\""))
                    return@runBlocking
                }
                
                if (active.size > 1) {
                    t.println("Multiple active sessions:")
                    active.forEach { 
                        t.println("  ${it.id.take(8)}  ${it.goal.take(50)}")
                    }
                    t.println(dim("Use: paradius follow <session-id>"))
                    return@runBlocking
                }
                
                val session = active.first()
                t.println(bold("Following session: ${session.id.take(8)}"))
                t.println(dim("Goal: ${session.goal}"))
                t.println(dim("Press Ctrl+C to stop following (session continues)"))
                t.println()
                
                val job = client.subscribeToProgress { progress ->
                    when (progress.status) {
                        "STARTED" -> t.println(cyan("▶ ${progress.task}") + dim(" [${progress.model}]"))
                        "COMPLETED" -> {
                            val icon = if (progress.outcome == "OK") green("✓") else red("✗")
                            val duration = progress.durationMs?.let { " (${it/1000}s)" } ?: ""
                            t.println("$icon ${progress.outcome}$duration")
                        }
                        else -> t.println(dim("· ${progress.status}"))
                    }
                }
                
                // Keep running until interrupted
                job.join()
                
            } catch (e: Exception) {
                if (e.message?.contains("cancel") != true) {
                    t.println(red("Error: ${e.message}"))
                }
            } finally {
                client.close()
            }
        }
    }
}

class TraceCommand : CliktCommand(name = "trace", help = "View decision trace") {
    private val t = Terminal()
    private val sessionId by argument(help = "Session ID")
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val response = client.getTrace(sessionId)
                
                if (response.isEmpty()) {
                    t.println(dim("No decisions traced for this session"))
                    return@runBlocking
                }
                
                response.forEach { decision ->
                    val typeColor = when (decision.type) {
                        "MODEL_SELECTED" -> cyan
                        "KNOWLEDGE_ACTIVATED" -> green
                        "ERROR_HANDLED" -> red
                        "USER_CORRECTION" -> yellow
                        else -> white
                    }
                    
                    t.println(typeColor(bold(decision.type)))
                    t.println(dim(decision.timestamp.take(19)))
                    t.println(decision.description)
                    t.println(dim(decision.reasoning.lines().joinToString("\n") { "  $it" }))
                    t.println()
                }
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
}

class RunCommand : CliktCommand(name = "run", help = "Start session and dispatch task") {
    private val t = Terminal()
    private val goal by argument(help = "Goal to accomplish")
    private val mode by option("--mode", "-m", help = "Execution mode").default("STANDARD")
    
    override fun run() {
        if (!DaemonLifecycle.ensureRunning()) {
            t.println(red("Daemon is not running"))
            return
        }
        
        runBlocking {
            val client = DaemonClient()
            try {
                val workspace = File(".").absolutePath
                
                // Start session
                t.println(cyan("Starting session..."))
                val session = client.startSession(workspace, goal)
                t.println(green("Session: ${session.id.take(8)}"))
                
                // Subscribe to progress
                val job = client.subscribeToProgress { progress ->
                    when (progress.status) {
                        "STARTED" -> t.println(cyan("▶ ${progress.task.take(60)}"))
                        "COMPLETED" -> {
                            val icon = if (progress.outcome == "OK") green("✓") else red("✗")
                            t.println("$icon Done")
                        }
                    }
                }
                
                // Dispatch
                t.println(dim("Dispatching..."))
                val result = client.dispatch(
                    sessionId = session.id,
                    task = goal,
                    taskType = "IMPLEMENT",
                    mode = mode
                )
                
                job.cancel()
                
                if (result.success) {
                    t.println(green("\n✓ Completed successfully"))
                } else {
                    val failure = result.error?.take(500) ?: result.output.take(500).ifEmpty { "Unknown error" }
                    t.println(red("\n✗ Failed: $failure"))
                }
                
            } catch (e: Exception) {
                t.println(red("Error: ${e.message}"))
            } finally {
                client.close()
            }
        }
    }
}

fun createCli(): Paradius {
    return Paradius().subcommands(
        DaemonCommand(),
        StatusCommand(),
        SessionsCommand().subcommands(
            ListSessionsCommand(),
            StartSessionCommand(),
            PauseSessionCommand(),
            ResumeSessionCommand(),
            AbortSessionCommand()
        ),
        FollowCommand(),
        RunCommand(),
        TraceCommand()
    )
}
