package com.paradius.infra.cursor

import kotlinx.serialization.Serializable

sealed class AgentResult {
    @Serializable
    data class Completed(
        val exitCode: Int,
        val output: String,
        val success: Boolean,
        val tokensIn: Int? = null,
        val tokensOut: Int? = null
    ) : AgentResult()
    
    object Timeout : AgentResult()
    object Interrupted : AgentResult()
    
    @Serializable
    data class Failed(
        val error: String,
        val exitCode: Int? = null
    ) : AgentResult()
}
