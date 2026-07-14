package com.paradius.core.session

import kotlinx.serialization.Serializable
import java.time.Instant

enum class DecisionType {
    MODEL_SELECTED,
    KNOWLEDGE_ACTIVATED,
    APPROACH_SELECTED,
    RETRY_DECIDED,
    TIMEOUT_HANDLED,
    ERROR_HANDLED,
    USER_CORRECTION
}

@Serializable
data class TracedDecision(
    val id: String,
    val sessionId: String,
    val dispatchId: String?,
    val timestamp: String,
    val type: String,
    val description: String,
    val reasoning: String,
    val metadata: Map<String, String> = emptyMap()
)
