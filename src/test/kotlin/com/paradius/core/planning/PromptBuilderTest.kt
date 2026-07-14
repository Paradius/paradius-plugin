package com.paradius.core.planning

import com.paradius.infra.cursor.ExecutionMode
import com.paradius.infra.muninn.Activation
import kotlin.test.Test
import kotlin.test.assertTrue

class PromptBuilderTest {
    
    @Test
    fun `MAX mode produces concise prompts`() {
        val builder = PromptBuilder(ExecutionMode.MAX)
        val prompt = builder.buildTaskPrompt("Create a file")
        
        assertTrue(prompt.length < 500, "MAX prompt should be concise, was ${prompt.length}")
        assertTrue(prompt.contains("## Task"))
    }
    
    @Test
    fun `ECONOMY mode produces detailed prompts`() {
        val builder = PromptBuilder(ExecutionMode.ECONOMY)
        val prompt = builder.buildTaskPrompt("Create a file")
        
        assertTrue(prompt.length > 300, "ECONOMY prompt should be detailed, was ${prompt.length}")
        assertTrue(prompt.contains("## Task"))
    }
    
    @Test
    fun `prompt includes knowledge when provided`() {
        val builder = PromptBuilder(ExecutionMode.STANDARD)
        val knowledge = listOf(
            Activation(
                id = "test-id",
                concept = "Pattern: File naming",
                content = "Use kebab-case",
                score = 0.9f
            )
        )
        
        val prompt = builder.buildTaskPrompt("Create a file", knowledge)
        
        assertTrue(prompt.contains("Pattern: File naming"))
        assertTrue(prompt.contains("kebab-case"))
    }
    
    @Test
    fun `prompt includes constraints when provided`() {
        val builder = PromptBuilder(ExecutionMode.STANDARD)
        val constraints = listOf("No external dependencies", "Must be async")
        
        val prompt = builder.buildTaskPrompt("Create a file", emptyList(), constraints)
        
        assertTrue(prompt.contains("No external dependencies"))
        assertTrue(prompt.contains("Must be async"))
    }
}
