package com.paradius.daemon

import com.paradius.config.Config
import com.paradius.core.knowledge.LearningEngine
import com.paradius.core.session.DispatchOrchestrator
import com.paradius.core.session.SessionManager
import com.paradius.daemon.routes.*
import com.paradius.infra.db.DecisionRepository
import com.paradius.infra.db.SessionRepository
import com.paradius.infra.muninn.MuninnClient
import io.ktor.serialization.kotlinx.json.*
import io.ktor.server.application.*
import io.ktor.server.cio.*
import io.ktor.server.engine.*
import io.ktor.server.plugins.contentnegotiation.*
import io.ktor.server.routing.*
import io.ktor.server.websocket.*
import kotlinx.coroutines.*
import kotlinx.serialization.json.Json
import java.util.concurrent.atomic.AtomicLong
import java.time.Duration as JavaDuration
import kotlin.time.Duration.Companion.minutes

class DaemonServer(
    private val config: Config,
    private val muninn: MuninnClient,
    private val sessionManager: SessionManager,
    private val orchestrator: DispatchOrchestrator,
    private val learningEngine: LearningEngine,
    private val decisionRepository: DecisionRepository
) {
    private var server: ApplicationEngine? = null
    private val lastActivity = AtomicLong(System.currentTimeMillis())
    private var shutdownJob: Job? = null
    
    fun resetActivity() {
        lastActivity.set(System.currentTimeMillis())
    }
    
    fun start() {
        server = embeddedServer(CIO, port = config.daemon.port) {
            install(ContentNegotiation) {
                json(Json {
                    prettyPrint = true
                    ignoreUnknownKeys = true
                    encodeDefaults = true
                })
            }
            install(WebSockets) {
                pingPeriod = JavaDuration.ofSeconds(15)
                timeout = JavaDuration.ofSeconds(15)
                maxFrameSize = Long.MAX_VALUE
                masking = false
            }
            
            routing {
                healthRoutes()
                statusRoutes(this@DaemonServer, muninn, sessionManager)
                sessionRoutes(this@DaemonServer, sessionManager)
                dispatchRoutes(this@DaemonServer, sessionManager, orchestrator)
                knowledgeRoutes(this@DaemonServer, muninn, learningEngine)
                traceRoutes(this@DaemonServer, decisionRepository)
            }
        }
        
        server?.start(wait = false)
        println("Daemon started on port ${config.daemon.port}")
        
        shutdownJob = CoroutineScope(Dispatchers.Default).launch {
            while (isActive) {
                delay(1.minutes)
                val idle = System.currentTimeMillis() - lastActivity.get()
                if (idle > config.daemon.shutdownAfterMinutes.minutes.inWholeMilliseconds) {
                    println("Auto-shutdown after ${config.daemon.shutdownAfterMinutes} minutes of inactivity")
                    stop()
                    break
                }
            }
        }
    }
    
    fun stop() {
        shutdownJob?.cancel()
        sessionManager.markAllRunningAsInterrupted()
        muninn.close()
        server?.stop(1000, 2000)
        println("Daemon stopped")
    }
    
    fun startAndWait() {
        start()
        Runtime.getRuntime().addShutdownHook(Thread { stop() })
        Thread.currentThread().join()
    }
}
