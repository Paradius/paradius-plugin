package com.paradius.config

import kotlinx.serialization.json.Json
import java.io.File

object ConfigLoader {
    
    private val json = Json { 
        ignoreUnknownKeys = true 
        prettyPrint = true
    }
    
    fun load(): Config {
        val configFile = File(getConfigPath())
        
        return if (configFile.exists()) {
            try {
                json.decodeFromString(Config.serializer(), configFile.readText())
            } catch (e: Exception) {
                System.err.println("Warning: Could not parse config.json, using defaults")
                Config()
            }
        } else {
            Config()
        }
    }
    
    fun save(config: Config) {
        val configFile = File(getConfigPath())
        configFile.parentFile?.mkdirs()
        configFile.writeText(json.encodeToString(Config.serializer(), config))
    }
    
    private fun getConfigPath(): String {
        return "${System.getProperty("user.home")}/.paradius/config.json"
    }
}
