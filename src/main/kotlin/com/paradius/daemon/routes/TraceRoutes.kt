package com.paradius.daemon.routes

import com.paradius.daemon.DaemonServer
import com.paradius.infra.db.DecisionRepository
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Route.traceRoutes(
    daemon: DaemonServer,
    decisionRepository: DecisionRepository
) {
    route("/trace") {
        
        // Get decisions for session
        get("/session/{id}") {
            daemon.resetActivity()
            val sessionId = call.parameters["id"]!!
            val decisions = decisionRepository.getForSession(sessionId)
            call.respond(decisions)
        }
        
        // Get decisions for dispatch
        get("/dispatch/{id}") {
            daemon.resetActivity()
            val dispatchId = call.parameters["id"]!!
            val decisions = decisionRepository.getForDispatch(dispatchId)
            call.respond(decisions)
        }
    }
}
