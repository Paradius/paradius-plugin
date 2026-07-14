package com.paradius.core.knowledge

import com.paradius.infra.db.SessionRepository
import com.paradius.infra.muninn.MemoryType
import com.paradius.infra.muninn.MuninnClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

class LearningEngine(
    private val muninn: MuninnClient,
    private val sessionRepository: SessionRepository
) {
    
    // Feedback -> reinforce engrams
    suspend fun applySessionFeedback(
        sessionId: String,
        rating: Int, // -1, 0, 1
        note: String?
    ) {
        val session = sessionRepository.getSession(sessionId) ?: return
        val engramIds = sessionRepository.getEngramsUsedInSession(sessionId)
        
        val delta = when {
            rating > 0 -> 0.15f   // Good: boost confidence
            rating < 0 -> -0.25f // Bad: penalize
            else -> 0f
        }
        
        if (delta != 0f) {
            engramIds.forEach { engramId ->
                try {
                    muninn.reinforce(engramId, delta, session.workspaceVault)
                } catch (e: Exception) {
                    // Engram might have decayed away
                }
            }
        }
        
        // Store feedback as engram for future reference
        if (note != null) {
            try {
                muninn.remember(
                    concept = "Feedback: ${session.goal.take(50)}",
                    content = """
                        Session: ${session.id}
                        Goal: ${session.goal}
                        Rating: $rating
                        Note: $note
                    """.trimIndent(),
                    tags = listOf("feedback", if (rating > 0) "positive" else if (rating < 0) "negative" else "neutral"),
                    memoryType = MemoryType.OBSERVATION,
                    vault = "default" // Use default vault to avoid auth issues
                )
            } catch (e: Exception) {
                // Vault might not exist or be locked - continue anyway
            }
        }
    }
    
    // Record a decision with traceability
    suspend fun recordDecision(
        sessionId: String,
        decision: String,
        rationale: String,
        alternatives: List<String> = emptyList(),
        vault: String
    ): String {
        return muninn.recordDecision(
            decision = decision,
            rationale = rationale,
            alternatives = alternatives,
            vault = vault
        )
    }
    
    // Seed initial knowledge from workspace
    suspend fun seedWorkspaceKnowledge(
        workspace: String,
        vault: String
    ) = withContext(Dispatchers.IO) {
        val workspaceDir = File(workspace)
        if (!workspaceDir.exists()) return@withContext
        
        // README
        seedReadme(workspaceDir, vault)
        
        // Package/dependency info
        seedDependencies(workspaceDir, vault)
        
        // Existing conventions
        seedConventions(workspaceDir, vault)
    }
    
    private suspend fun seedReadme(dir: File, vault: String) {
        val readme = listOf("README.md", "README.txt", "readme.md")
            .map { File(dir, it) }
            .firstOrNull { it.exists() }
            ?: return
        
        val content = readme.readText().take(2000)
        
        muninn.remember(
            concept = "Project: ${dir.name} - README",
            content = content,
            tags = listOf("project", "readme", "overview"),
            memoryType = MemoryType.FACT,
            vault = vault
        )
    }
    
    private suspend fun seedDependencies(dir: File, vault: String) {
        // Kotlin/Java
        File(dir, "build.gradle.kts").takeIf { it.exists() }?.let { file ->
            muninn.remember(
                concept = "Project: ${dir.name} - Dependencies (Gradle Kotlin)",
                content = extractDependencies(file.readText()),
                tags = listOf("project", "dependencies", "gradle", "kotlin"),
                memoryType = MemoryType.FACT,
                vault = vault
            )
        }
        
        // Node.js
        File(dir, "package.json").takeIf { it.exists() }?.let { file ->
            muninn.remember(
                concept = "Project: ${dir.name} - Dependencies (npm)",
                content = file.readText().take(2000),
                tags = listOf("project", "dependencies", "npm", "node"),
                memoryType = MemoryType.FACT,
                vault = vault
            )
        }
        
        // Python
        File(dir, "requirements.txt").takeIf { it.exists() }?.let { file ->
            muninn.remember(
                concept = "Project: ${dir.name} - Dependencies (Python)",
                content = file.readText().take(2000),
                tags = listOf("project", "dependencies", "python", "pip"),
                memoryType = MemoryType.FACT,
                vault = vault
            )
        }
    }
    
    private fun extractDependencies(gradleContent: String): String {
        val depSection = gradleContent
            .substringAfter("dependencies {", "")
            .substringBefore("}", "")
        return if (depSection.isNotEmpty()) "dependencies {\n$depSection\n}" else gradleContent.take(1000)
    }
    
    private suspend fun seedConventions(dir: File, vault: String) {
        // Look for existing coding standards
        listOf(
            ".editorconfig",
            ".prettierrc",
            ".eslintrc.json",
            "ktlint.gradle.kts",
            "AGENTS.md",
            "CLAUDE.md"
        ).forEach { filename ->
            File(dir, filename).takeIf { it.exists() }?.let { file ->
                muninn.remember(
                    concept = "Convention: ${dir.name} - $filename",
                    content = file.readText().take(1500),
                    tags = listOf("convention", "style", filename.substringBefore(".")),
                    memoryType = MemoryType.FACT,
                    vault = vault
                )
            }
        }
    }
    
    // Learn from successful patterns
    suspend fun learnPattern(
        pattern: String,
        description: String,
        example: String,
        tags: List<String>,
        vault: String
    ): String {
        return muninn.remember(
            concept = "Pattern: $pattern",
            content = """
                Description: $description
                
                Example:
                $example
            """.trimIndent(),
            tags = listOf("pattern", "learned") + tags,
            memoryType = MemoryType.FACT,
            vault = vault
        )
    }
    
    // Record an issue/problem for future avoidance
    suspend fun recordIssue(
        issue: String,
        context: String,
        resolution: String?,
        vault: String
    ): String {
        return muninn.remember(
            concept = "Issue: $issue",
            content = """
                Context: $context
                Resolution: ${resolution ?: "Unresolved"}
            """.trimIndent(),
            tags = listOf("issue", if (resolution != null) "resolved" else "unresolved"),
            memoryType = MemoryType.ISSUE,
            vault = vault
        )
    }
}
