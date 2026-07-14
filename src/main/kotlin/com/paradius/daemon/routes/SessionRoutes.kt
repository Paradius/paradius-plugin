package com.paradius.daemon.routes

import com.paradius.core.session.SessionManager
import com.paradius.daemon.DaemonServer
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.server.websocket.*
import io.ktor.websocket.*
import kotlinx.coroutines.flow.filter
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class StartSessionRequest(
    val workspace: String,
    val goal: String,
    val name: String? = null
)

@Serializable
data class ResumeRequest(
    val correction: String? = null
)

@Serializable
data class FeedbackRequest(
    val rating: Int,
    val note: String? = null
)

fun Route.sessionRoutes(daemon: DaemonServer, sessionManager: SessionManager) {
    route("/sessions") {
        
        // List sessions
        get {
            daemon.resetActivity()
            val workspace = call.request.queryParameters["workspace"]
            val sessions = sessionManager.listSessions(workspace)
            call.respond(sessions)
        }
        
        // Get active sessions
        get("/active") {
            daemon.resetActivity()
            val workspace = call.request.queryParameters["workspace"]
            val sessions = sessionManager.getActiveSessions(workspace)
            call.respond(sessions)
        }
        
        // Start new session
        post {
            daemon.resetActivity()
            val request = call.receive<StartSessionRequest>()
            val session = sessionManager.startSession(
                workspace = request.workspace,
                goal = request.goal,
                name = request.name
            )
            call.respond(HttpStatusCode.Created, session)
        }
        
        // Get session by ID
        get("/{id}") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            val session = sessionManager.getSession(id)
            if (session != null) {
                call.respond(session)
            } else {
                call.respond(HttpStatusCode.NotFound, mapOf("error" to "Session not found"))
            }
        }
        
        // Pause session
        post("/{id}/pause") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            sessionManager.pauseSession(id)
            call.respond(mapOf("ok" to true))
        }
        
        // Resume session
        post("/{id}/resume") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            val request = call.receive<ResumeRequest>()
            sessionManager.resumeSession(id, request.correction)
            call.respond(mapOf("ok" to true))
        }
        
        // Abort session
        post("/{id}/abort") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            sessionManager.abortSession(id)
            call.respond(mapOf("ok" to true))
        }
        
        // Complete session
        post("/{id}/complete") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            sessionManager.completeSession(id)
            call.respond(mapOf("ok" to true))
        }
        
        // Record feedback
        post("/{id}/feedback") {
            daemon.resetActivity()
            val id = call.parameters["id"]!!
            try {
                val request = call.receive<FeedbackRequest>()
                sessionManager.recordFeedback(id, request.rating, request.note)
                call.respond(mapOf("ok" to true))
            } catch (e: Exception) {
                call.respond(HttpStatusCode.InternalServerError, mapOf("error" to (e.message ?: "Unknown error")))
            }
        }
        
        // WebSocket for events
        webSocket("/{id}/events") {
            val id = call.parameters["id"]!!
            sessionManager.events
                .filter { it.sessionId == id }
                .collect { event ->
                    send(Frame.Text(Json.encodeToString(event)))
                }
        }
    }
}
