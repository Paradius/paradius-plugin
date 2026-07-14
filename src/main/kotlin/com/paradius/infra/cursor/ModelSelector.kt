package com.paradius.infra.cursor

enum class TaskType {
    // Thinking tasks → Opus
    PLAN, DECIDE, REVIEW, SYNTHESIZE,
    // Doing tasks → Composer
    IMPLEMENT, EXPLORE, TEST, GENERATE
}

object ModelSelector {
    
    private const val OPUS_LATEST = "claude-opus-4"
    private const val OPUS_BASELINE = "claude-opus-4.5"
    private const val COMPOSER_LATEST = "composer-2.5"
    
    fun selectModel(taskType: TaskType, mode: ExecutionMode = ExecutionMode.STANDARD): String {
        return when (mode) {
            ExecutionMode.CUBA -> "auto"
            ExecutionMode.ECONOMY -> COMPOSER_LATEST
            ExecutionMode.STANDARD -> when (taskType) {
                TaskType.PLAN, TaskType.DECIDE, TaskType.REVIEW, TaskType.SYNTHESIZE -> OPUS_BASELINE
                else -> COMPOSER_LATEST
            }
            ExecutionMode.MAX -> when (taskType) {
                TaskType.PLAN, TaskType.DECIDE, TaskType.REVIEW, TaskType.SYNTHESIZE -> OPUS_LATEST
                else -> COMPOSER_LATEST
            }
        }
    }
    
    fun isThinkingTask(taskType: TaskType): Boolean {
        return taskType in listOf(TaskType.PLAN, TaskType.DECIDE, TaskType.REVIEW, TaskType.SYNTHESIZE)
    }
}

enum class ExecutionMode {
    CUBA,      // Sin suscripción, auto
    ECONOMY,   // Todo composer
    STANDARD,  // Opus baseline para pensar, composer para hacer
    MAX        // Opus latest para pensar, composer para hacer
}
