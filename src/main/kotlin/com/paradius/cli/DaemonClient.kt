package com.paradius.cli

import com.paradius.core.session.DispatchProgress
import com.paradius.core.session.DispatchResult
import com.paradius.core.session.Session
import com.paradius.core.session.TracedDecision
import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.engine.cio.*
import io.ktor.client.plugins.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.plugins.websocket.*
import io.ktor.client.request.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import io.ktor.websocket.*
import kotlinx.coroutines.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

class DaemonClient(
    private val baseUrl: String = "http://localhost:8480"
) {
    private val json = Json { ignoreUnknownKeys = true }
    
    private val client = HttpClient(CIO) {
        install(HttpTimeout) {
            requestTimeoutMillis = 600_000
            socketTimeoutMillis = 600_000
            connectTimeoutMillis = 30_000
        }
        install(ContentNegotiation) { 
            json(json)
        }
        install(WebSockets)
    }
    
    // Check if daemon is running
    suspend fun isRunning(): Boolean {
        return try {
            client.get("$baseUrl/health").status == HttpStatusCode.OK
        } catch (e: Exception) {
            false
        }
    }
    
    // Status
    suspend fun status(): StatusResponse {
        return client.get("$baseUrl/status").body()
    }
    
    // Sessions
    suspend fun listSessions(workspace: String? = null): List<Session> {
        return client.get("$baseUrl/sessions") {
            workspace?.let { parameter("workspace", it) }
        }.body()
    }
    
    suspend fun getActiveSessions(workspace: String? = null): List<Session> {
        return client.get("$baseUrl/sessions/active") {
            workspace?.let { parameter("workspace", it) }
        }.body()
    }
    
    suspend fun startSession(workspace: String, goal: String, name: String? = null): Session {
        return client.post("$baseUrl/sessions") {
            contentType(ContentType.Application.Json)
            setBody(mapOf(
                "workspace" to workspace,
                "goal" to goal,
                "name" to name
            ))
        }.body()
    }
    
    suspend fun pauseSession(id: String) {
        client.post("$baseUrl/sessions/$id/pause")
    }
    
    suspend fun resumeSession(id: String, correction: String? = null) {
        client.post("$baseUrl/sessions/$id/resume") {
            contentType(ContentType.Application.Json)
            setBody(mapOf("correction" to correction))
        }
    }
    
    suspend fun abortSession(id: String) {
        client.post("$baseUrl/sessions/$id/abort")
    }
    
    // Dispatch
    suspend fun dispatch(
        sessionId: String,
        task: String,
        taskType: String = "IMPLEMENT",
        mode: String = "STANDARD"
    ): DispatchResult {
        return client.post("$baseUrl/dispatch") {
            contentType(ContentType.Application.Json)
            setBody(mapOf(
                "sessionId" to sessionId,
                "task" to task,
                "taskType" to taskType,
                "mode" to mode
            ))
        }.body()
    }
    
    suspend fun getTrace(sessionId: String): List<TracedDecision> {
        return client.get("$baseUrl/trace/session/$sessionId").body()
    }
    
    // Subscribe to dispatch progress
    fun subscribeToProgress(onProgress: (DispatchProgress) -> Unit): Job {
        return CoroutineScope(Dispatchers.IO).launch {
            try {
                client.webSocket("$baseUrl/dispatch/stream") {
                    for (frame in incoming) {
                        if (frame is Frame.Text) {
                            val progress = json.decodeFromString<DispatchProgress>(frame.readText())
                            onProgress(progress)
                        }
                    }
                }
            } catch (e: Exception) {
                // Connection closed
            }
        }
    }
    
    fun close() {
        client.close()
    }
}

@Serializable
data class StatusResponse(
    val version: String,
    val status: String,
    val activeSessions: Int,
    val muninnConnected: Boolean
)
