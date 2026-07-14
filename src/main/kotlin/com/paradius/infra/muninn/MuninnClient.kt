package com.paradius.infra.muninn

import com.paradius.config.MuninnConfig
import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.engine.cio.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.json.Json

class MuninnClient(private val config: MuninnConfig) {
    
    private val client = HttpClient(CIO) {
        install(ContentNegotiation) {
            json(Json {
                ignoreUnknownKeys = true
                prettyPrint = true
            })
        }
    }
    
    private val baseUrl = config.url
    
    // --- Write operations ---
    
    suspend fun remember(
        concept: String,
        content: String,
        tags: List<String> = emptyList(),
        memoryType: MemoryType = MemoryType.FACT,
        vault: String = config.globalVault
    ): String {
        val response = client.post("$baseUrl/api/engrams") {
            parameter("vault", vault)
            contentType(ContentType.Application.Json)
            if (config.token.isNotEmpty()) {
                header("Authorization", "Bearer ${config.token}")
            }
            setBody(WriteRequest(
                concept = concept,
                content = content,
                tags = tags,
                type = memoryType.apiName
            ))
        }
        return response.body<WriteResponse>().id
    }
    
    suspend fun recordDecision(
        decision: String,
        rationale: String,
        alternatives: List<String> = emptyList(),
        vault: String = config.globalVault
    ): String {
        return remember(
            concept = "Decision: ${decision.take(100)}",
            content = """
                Decision: $decision
                Rationale: $rationale
                Alternatives: ${alternatives.joinToString(", ")}
            """.trimIndent(),
            tags = listOf("decision"),
            memoryType = MemoryType.DECISION,
            vault = vault
        )
    }
    
    // --- Read operations ---
    
    suspend fun activate(
        context: List<String>,
        limit: Int = 10,
        vault: String = config.globalVault
    ): List<Activation> {
        val response = client.post("$baseUrl/api/activate") {
            parameter("vault", vault)
            contentType(ContentType.Application.Json)
            if (config.token.isNotEmpty()) {
                header("Authorization", "Bearer ${config.token}")
            }
            setBody(ActivateRequest(context = context, limit = limit))
        }
        return response.body<ActivateResponse>().activations
    }
    
    suspend fun read(
        engramId: String,
        vault: String = config.globalVault
    ): Engram {
        return client.get("$baseUrl/api/engrams/$engramId") {
            parameter("vault", vault)
            if (config.token.isNotEmpty()) {
                header("Authorization", "Bearer ${config.token}")
            }
        }.body()
    }
    
    // --- Feedback operations ---
    
    suspend fun reinforce(
        engramId: String,
        delta: Float,
        vault: String = config.globalVault
    ) {
        client.post("$baseUrl/api/engrams/$engramId/reinforce") {
            parameter("vault", vault)
            contentType(ContentType.Application.Json)
            if (config.token.isNotEmpty()) {
                header("Authorization", "Bearer ${config.token}")
            }
            setBody(ReinforceRequest(confidence_delta = delta))
        }
    }
    
    // --- Utility operations ---
    
    suspend fun stats(vault: String = config.globalVault): VaultStats {
        return try {
            client.get("$baseUrl/api/stats") {
                parameter("vault", vault)
                if (config.token.isNotEmpty()) {
                    header("Authorization", "Bearer ${config.token}")
                }
            }.body()
        } catch (e: Exception) {
            VaultStats()
        }
    }
    
    suspend fun healthCheck(): Boolean {
        return try {
            val response = client.get("$baseUrl/api/health")
            response.status == HttpStatusCode.OK
        } catch (e: Exception) {
            false
        }
    }
    
    fun close() {
        client.close()
    }
}
