package com.paradius.config

import kotlinx.serialization.Serializable

@Serializable
data class Config(
    val daemon: DaemonConfig = DaemonConfig(),
    val muninn: MuninnConfig = MuninnConfig()
)

@Serializable
data class DaemonConfig(
    val port: Int = 8480,
    val shutdownAfterMinutes: Int = 30
)

@Serializable
data class MuninnConfig(
    val url: String = "http://localhost:8475",
    val token: String = "",
    val globalVault: String = "global"
)
