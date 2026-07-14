package com.paradius.core.session

import com.paradius.infra.db.DecisionRepository
import com.paradius.infra.muninn.Activation
import com.paradius.infra.cursor.ExecutionMode
import com.paradius.infra.cursor.TaskType

class DecisionTracer(
    private val repository: DecisionRepository
) {
    
    fun traceModelSelection(
        sessionId: String,
        dispatchId: String,
        selectedModel: String,
        taskType: TaskType,
        mode: ExecutionMode
    ): TracedDecision {
        return repository.record(
            sessionId = sessionId,
            dispatchId = dispatchId,
            type = DecisionType.MODEL_SELECTED.name,
            description = "Selected model: $selectedModel",
            reasoning = buildString {
                append("Task type: ${taskType.name}\n")
                append("Execution mode: ${mode.name}\n")
                append("Reasoning: ")
                append(when {
                    mode == ExecutionMode.CUBA -> "CUBA mode uses 'auto' for all tasks"
                    mode == ExecutionMode.ECONOMY -> "ECONOMY mode uses composer for cost efficiency"
                    taskType in listOf(TaskType.PLAN, TaskType.DECIDE, TaskType.REVIEW) ->
                        "Thinking task requires high-capability model"
                    else -> "Implementation task uses efficient model"
                })
            }
        )
    }
    
    fun traceKnowledgeActivation(
        sessionId: String,
        dispatchId: String,
        context: List<String>,
        activations: List<Activation>
    ): TracedDecision {
        return repository.record(
            sessionId = sessionId,
            dispatchId = dispatchId,
            type = DecisionType.KNOWLEDGE_ACTIVATED.name,
            description = "Activated ${activations.size} engrams",
            reasoning = buildString {
                append("Query context: ${context.joinToString(", ").take(100)}\n\n")
                append("Top activations:\n")
                activations.take(5).forEachIndexed { i, a ->
                    append("${i + 1}. ${a.concept} (score: ${a.score})\n")
                }
            }
        )
    }
    
    fun traceRetry(
        sessionId: String,
        dispatchId: String,
        reason: String,
        attemptNumber: Int
    ): TracedDecision {
        return repository.record(
            sessionId = sessionId,
            dispatchId = dispatchId,
            type = DecisionType.RETRY_DECIDED.name,
            description = "Retry attempt #$attemptNumber",
            reasoning = reason
        )
    }
    
    fun traceError(
        sessionId: String,
        dispatchId: String?,
        error: String,
        action: String
    ): TracedDecision {
        return repository.record(
            sessionId = sessionId,
            dispatchId = dispatchId,
            type = DecisionType.ERROR_HANDLED.name,
            description = "Error: ${error.take(100)}",
            reasoning = "Action taken: $action"
        )
    }
    
    fun traceUserCorrection(
        sessionId: String,
        correction: String
    ): TracedDecision {
        return repository.record(
            sessionId = sessionId,
            dispatchId = null,
            type = DecisionType.USER_CORRECTION.name,
            description = "User provided correction",
            reasoning = correction
        )
    }
}
