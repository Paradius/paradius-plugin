package com.paradius.infra.muninn

import kotlinx.serialization.Serializable

enum class MemoryType(val apiName: String) {
    FACT("fact"),
    DECISION("decision"),
    OBSERVATION("observation"),
    ISSUE("issue"),
    TASK("task")
}

@Serializable
data class Engram(
    val id: String,
    val concept: String,
    val content: String,
    val confidence: Float = 1.0f,
    val accessCount: Int = 0,
    val tags: List<String> = emptyList(),
    val memoryType: String = "fact"
)

@Serializable
data class Activation(
    val id: String,
    val concept: String,
    val content: String,
    val score: Float,
    val confidence: Float = 1.0f
) {
    // Helper to convert to Engram for compatibility
    fun toEngram() = Engram(
        id = id,
        concept = concept,
        content = content,
        confidence = confidence
    )
}

@Serializable
data class WriteRequest(
    val concept: String,
    val content: String,
    val tags: List<String> = emptyList(),
    val type: String = "fact"
)

@Serializable
data class WriteResponse(
    val id: String
)

@Serializable
data class ActivateRequest(
    val context: List<String>,
    val limit: Int = 10
)

@Serializable
data class ActivateResponse(
    val activations: List<Activation>
)

@Serializable
data class ReinforceRequest(
    val confidence_delta: Float
)

@Serializable
data class VaultStats(
    val totalEngrams: Int = 0,
    val avgConfidence: Float = 0f,
    val totalAssociations: Int = 0
)

@Serializable
data class ContradictionRequest(
    val statement: String
)

@Serializable
data class Contradiction(
    val engramId: String,
    val concept: String,
    val conflictReason: String
)
