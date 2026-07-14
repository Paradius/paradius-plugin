package com.paradius.infra.cursor

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ModelSelectorTest {
    
    @Test
    fun `CUBA mode always returns auto`() {
        TaskType.values().forEach { taskType ->
            val model = ModelSelector.selectModel(taskType, ExecutionMode.CUBA)
            assertEquals("auto", model)
        }
    }
    
    @Test
    fun `ECONOMY mode always returns composer`() {
        TaskType.values().forEach { taskType ->
            val model = ModelSelector.selectModel(taskType, ExecutionMode.ECONOMY)
            assertTrue(model.contains("composer"))
        }
    }
    
    @Test
    fun `STANDARD mode uses opus for thinking tasks`() {
        val thinkingTasks = listOf(TaskType.PLAN, TaskType.DECIDE, TaskType.REVIEW, TaskType.SYNTHESIZE)
        thinkingTasks.forEach { taskType ->
            val model = ModelSelector.selectModel(taskType, ExecutionMode.STANDARD)
            assertTrue(model.contains("opus"), "Expected opus for $taskType, got $model")
        }
    }
    
    @Test
    fun `STANDARD mode uses composer for doing tasks`() {
        val doingTasks = listOf(TaskType.IMPLEMENT, TaskType.EXPLORE, TaskType.TEST, TaskType.GENERATE)
        doingTasks.forEach { taskType ->
            val model = ModelSelector.selectModel(taskType, ExecutionMode.STANDARD)
            assertTrue(model.contains("composer"), "Expected composer for $taskType, got $model")
        }
    }
    
    @Test
    fun `MAX mode uses latest opus for thinking`() {
        val model = ModelSelector.selectModel(TaskType.PLAN, ExecutionMode.MAX)
        assertTrue(model.contains("opus-4") && !model.contains("4.5"))
    }
}
