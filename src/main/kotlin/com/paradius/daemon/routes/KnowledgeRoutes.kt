package com.paradius.daemon.routes

import com.paradius.core.knowledge.LearningEngine
import com.paradius.daemon.DaemonServer
import com.paradius.infra.muninn.MuninnClient
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.Serializable

@Serializable
data class ActivateRequest(
    val context: List<String>,
    val vault: String,
    val limit: Int = 10
)

@Serializable
data class RememberRequest(
    val concept: String,
    val content: String,
    val tags: List<String> = emptyList(),
    val vault: String
)

@Serializable
data class LearnPatternRequest(
    val pattern: String,
    val description: String,
    val example: String,
    val tags: List<String> = emptyList(),
    val vault: String
)

fun Route.knowledgeRoutes(
    daemon: DaemonServer,
    muninn: MuninnClient,
    learningEngine: LearningEngine
) {
    route("/knowledge") {
        
        // Activate (retrieve relevant knowledge)
        post("/activate") {
            daemon.resetActivity()
            val request = call.receive<ActivateRequest>()
            val activations = muninn.activate(
                context = request.context,
                limit = request.limit,
                vault = request.vault
            )
            call.respond(activations)
        }
        
        // Remember (store new knowledge)
        post("/remember") {
            daemon.resetActivity()
            val request = call.receive<RememberRequest>()
            val id = muninn.remember(
                concept = request.concept,
                content = request.content,
                tags = request.tags,
                vault = request.vault
            )
            call.respond(mapOf("id" to id))
        }
        
        // Learn pattern
        post("/patterns") {
            daemon.resetActivity()
            val request = call.receive<LearnPatternRequest>()
            val id = learningEngine.learnPattern(
                pattern = request.pattern,
                description = request.description,
                example = request.example,
                tags = request.tags,
                vault = request.vault
            )
            call.respond(mapOf("id" to id))
        }
        
        // Stats
        get("/stats") {
            daemon.resetActivity()
            val vault = call.request.queryParameters["vault"] ?: "global"
            val stats = muninn.stats(vault)
            call.respond(stats)
        }
    }
}
