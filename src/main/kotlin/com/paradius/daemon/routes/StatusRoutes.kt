package com.paradius.daemon.routes

import com.paradius.core.session.SessionManager
import com.paradius.daemon.DaemonServer
import com.paradius.infra.muninn.MuninnClient
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.Serializable

@Serializable
data class StatusResponse(
    val version: String = "3.0.0-alpha",
    val status: String = "running",
    val activeSessions: Int = 0,
    val muninnConnected: Boolean = false
)

fun Route.statusRoutes(
    daemon: DaemonServer, 
    muninn: MuninnClient,
    sessionManager: SessionManager
) {
    get("/status") {
        daemon.resetActivity()
        val muninnOk = muninn.healthCheck()
        val activeSessions = sessionManager.getActiveSessions().size
        call.respond(StatusResponse(
            activeSessions = activeSessions,
            muninnConnected = muninnOk
        ))
    }
}
