package com.paradius.infra.cursor

import kotlinx.coroutines.runBlocking
import java.io.File
import kotlin.test.Test
import kotlin.test.assertTrue

class CursorAgentTest {
    
    @Test
    fun `model selector returns correct model for task type`() {
        val thinkModel = ModelSelector.selectModel(TaskType.PLAN, ExecutionMode.STANDARD)
        val workModel = ModelSelector.selectModel(TaskType.IMPLEMENT, ExecutionMode.STANDARD)
        
        assertTrue(thinkModel.contains("opus"))
        assertTrue(workModel.contains("composer"))
    }
}
