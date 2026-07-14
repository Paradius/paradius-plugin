package com.paradius.core.planning

import com.paradius.infra.cursor.ExecutionMode
import com.paradius.infra.muninn.Activation

class PromptBuilder(private val mode: ExecutionMode) {
    
    fun buildTaskPrompt(
        task: String,
        knowledge: List<Activation> = emptyList(),
        constraints: List<String> = emptyList()
    ): String {
        return when (mode) {
            ExecutionMode.MAX -> buildConcisePrompt(task, knowledge, constraints)
            ExecutionMode.STANDARD -> buildStructuredPrompt(task, knowledge, constraints)
            ExecutionMode.ECONOMY, ExecutionMode.CUBA -> buildDetailedPrompt(task, knowledge, constraints)
        }
    }
    
    private fun buildConcisePrompt(
        task: String,
        knowledge: List<Activation>,
        constraints: List<String>
    ): String {
        val knowledgeSection = if (knowledge.isNotEmpty()) {
            """
            ## Context
            ${knowledge.take(5).joinToString("\n") { "- ${it.concept}" }}
            """.trimIndent()
        } else ""
        
        val constraintsSection = if (constraints.isNotEmpty()) {
            """
            ## Constraints
            ${constraints.joinToString("\n") { "- $it" }}
            """.trimIndent()
        } else ""
        
        return """
            ## Task
            $task
            
            $knowledgeSection
            $constraintsSection
        """.trimIndent().trim()
    }
    
    private fun buildStructuredPrompt(
        task: String,
        knowledge: List<Activation>,
        constraints: List<String>
    ): String {
        val knowledgeSection = if (knowledge.isNotEmpty()) {
            """
            ## Relevant Knowledge
            ${knowledge.take(7).joinToString("\n\n") { 
                "### ${it.concept}\n${it.content.take(500)}" 
            }}
            """.trimIndent()
        } else ""
        
        val constraintsSection = if (constraints.isNotEmpty()) {
            """
            ## Constraints
            ${constraints.joinToString("\n") { "- $it" }}
            """.trimIndent()
        } else ""
        
        return """
            ## Task
            $task
            
            $knowledgeSection
            
            $constraintsSection
            
            ## Approach
            1. Analyze the existing patterns in the codebase
            2. Apply the solution following project conventions
            3. Verify consistency
        """.trimIndent().trim()
    }
    
    private fun buildDetailedPrompt(
        task: String,
        knowledge: List<Activation>,
        constraints: List<String>
    ): String {
        val knowledgeSection = if (knowledge.isNotEmpty()) {
            """
            ## Relevant Knowledge (IMPORTANT - follow these patterns)
            ${knowledge.take(10).joinToString("\n\n") { 
                "### ${it.concept}\n${it.content}" 
            }}
            """.trimIndent()
        } else ""
        
        val constraintsSection = if (constraints.isNotEmpty()) {
            """
            ## Constraints (DO NOT VIOLATE)
            ${constraints.joinToString("\n") { "- ⚠️ $it" }}
            """.trimIndent()
        } else ""
        
        return """
            ## Task
            $task
            
            $knowledgeSection
            
            $constraintsSection
            
            ## Step-by-step Instructions
            1. First, analyze the task requirements carefully
            2. Review any relevant knowledge provided above
            3. Check existing patterns in the codebase
            4. Implement the solution following conventions
            5. Verify your changes compile and work correctly
            
            ## Before Finishing
            - [ ] Code follows project conventions
            - [ ] No syntax errors
            - [ ] Changes are minimal and focused
            
            Let's think step by step.
        """.trimIndent().trim()
    }
}
