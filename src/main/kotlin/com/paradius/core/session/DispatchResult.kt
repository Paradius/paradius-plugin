package com.paradius.core.session

import kotlinx.serialization.Serializable

@Serializable
data class DispatchResult(
    val dispatchId: String,
    val success: Boolean,
    val output: String,
    val error: String? = null,
    val tokensIn: Int? = null,
    val tokensOut: Int? = null,
    val durationMs: Long
)
