package com.paradius.core.session

import kotlinx.serialization.Serializable
import java.time.Instant

enum class SessionStatus {
    RUNNING, PAUSED, INTERRUPTED, COMPLETED, ABORTED
}

@Serializable
data class Session(
    val id: String,
    val workspace: String,
    val workspaceVault: String,
    val name: String?,
    val goal: String,
    val status: SessionStatus,
    val startedAt: String, // ISO timestamp
    val endedAt: String? = null,
    val feedbackRating: Int? = null,
    val feedbackNote: String? = null
)

@Serializable
data class Dispatch(
    val id: String,
    val sessionId: String,
    val parentDispatchId: String? = null,
    val model: String,
    val task: String,
    val resultSummary: String? = null,
    val startedAt: String,
    val endedAt: String? = null,
    val durationMs: Long? = null,
    val tokensIn: Int? = null,
    val tokensOut: Int? = null,
    val outcome: String // OK, FAIL, TIMEOUT, CANCELLED
)
