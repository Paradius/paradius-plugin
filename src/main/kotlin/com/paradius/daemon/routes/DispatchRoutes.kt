package com.paradius.daemon.routes

import com.paradius.core.session.DispatchOrchestrator
import com.paradius.core.session.SessionManager
import com.paradius.daemon.DaemonServer
import com.paradius.infra.cursor.ExecutionMode
import com.paradius.infra.cursor.TaskType
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.server.websocket.*
import io.ktor.websocket.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class DispatchRequest(
    val sessionId: String,
    val task: String,
    val taskType: String = "IMPLEMENT", // PLAN, IMPLEMENT, REVIEW, etc.
    val mode: String = "STANDARD",       // CUBA, ECONOMY, STANDARD, MAX
    val timeoutMinutes: Int = 10
)

fun Route.dispatchRoutes(
    daemon: DaemonServer,
    sessionManager: SessionManager,
    orchestrator: DispatchOrchestrator
) {
    
    // Execute dispatch (async)
    post("/dispatch") {
        daemon.resetActivity()
        val request = call.receive<DispatchRequest>()
        
        val session = sessionManager.getSession(request.sessionId)
        if (session == null) {
            call.respond(HttpStatusCode.NotFound, mapOf("error" to "Session not found"))
            return@post
        }
        
        val taskType = try {
            TaskType.valueOf(request.taskType)
        } catch (e: Exception) {
            TaskType.IMPLEMENT
        }
        
        val mode = try {
            ExecutionMode.valueOf(request.mode)
        } catch (e: Exception) {
            ExecutionMode.STANDARD
        }
        
        val result = orchestrator.dispatch(
            session = session,
            task = request.task,
            taskType = taskType,
            mode = mode,
            timeout = kotlin.time.Duration.parse("${request.timeoutMinutes}m")
        )
        
        call.respond(result)
    }
    
    // WebSocket for dispatch progress
    webSocket("/dispatch/stream") {
        orchestrator.progress.collect { progress ->
            send(Frame.Text(Json.encodeToString(progress)))
        }
    }
}
