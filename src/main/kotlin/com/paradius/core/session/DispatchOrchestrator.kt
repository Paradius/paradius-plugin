package com.paradius.core.session

import com.paradius.config.Config
import com.paradius.infra.cursor.*
import com.paradius.infra.db.SessionRepository
import com.paradius.infra.muninn.MuninnClient
import com.paradius.core.planning.PromptBuilder
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import java.io.File
import kotlin.time.Duration.Companion.minutes

class DispatchOrchestrator(
    private val config: Config,
    private val repository: SessionRepository,
    private val muninn: MuninnClient,
    private val tracer: DecisionTracer
) {
    
    private val _progress = MutableSharedFlow<DispatchProgress>()
    val progress: SharedFlow<DispatchProgress> = _progress
    
    suspend fun dispatch(
        session: Session,
        task: String,
        taskType: TaskType,
        parentDispatchId: String? = null,
        mode: ExecutionMode = ExecutionMode.STANDARD,
        timeout: kotlin.time.Duration = 10.minutes,
        onOutput: (String) -> Unit = {}
    ): DispatchResult {
        
        // 1. Select model
        val model = ModelSelector.selectModel(taskType, mode)
        
        // 2. Create dispatch record FIRST
        val dispatch = repository.createDispatch(
            sessionId = session.id,
            model = model,
            task = task,
            parentDispatchId = parentDispatchId
        )
        
        // 3. Trace model selection
        tracer.traceModelSelection(
            sessionId = session.id,
            dispatchId = dispatch.id,
            selectedModel = model,
            taskType = taskType,
            mode = mode
        )
        
        // 4. Activate knowledge
        val knowledge = try {
            muninn.activate(
                context = listOf(task),
                limit = if (mode == ExecutionMode.MAX) 5 else 10,
                vault = session.workspaceVault
            )
        } catch (e: Exception) {
            emptyList()
        }
        
        // 5. Trace knowledge activation
        if (knowledge.isNotEmpty()) {
            tracer.traceKnowledgeActivation(
                sessionId = session.id,
                dispatchId = dispatch.id,
                context = listOf(task),
                activations = knowledge
            )
        }
        
        // 6. Build prompt
        val promptBuilder = PromptBuilder(mode)
        val prompt = promptBuilder.buildTaskPrompt(
            task = task,
            knowledge = knowledge
        )
        
        // 7. Record engrams used
        if (knowledge.isNotEmpty()) {
            repository.recordEngramsUsed(
                dispatchId = dispatch.id,
                engramIds = knowledge.map { it.id }
            )
        }
        
        val startTime = System.currentTimeMillis()
        
        // 8. Emit start event
        _progress.emit(DispatchProgress(
            dispatchId = dispatch.id,
            sessionId = session.id,
            status = "STARTED",
            model = model,
            task = task.take(100)
        ))
        
        // 9. Execute agent
        val agent = CursorAgent(
            workingDir = File(session.workspace),
            onOutput = { line ->
                onOutput(line)
            }
        )
        
        val result = agent.execute(
            prompt = prompt,
            model = model,
            timeout = timeout
        )
        
        val durationMs = System.currentTimeMillis() - startTime
        
        // 10. Process result
        val (outcome, output, error) = when (result) {
            is AgentResult.Completed -> Triple(
                if (result.success) "OK" else "FAIL",
                result.output,
                if (result.success) null else result.output.trim().ifEmpty { "Agent exited with code ${result.exitCode}" }
            )
            is AgentResult.Timeout -> Triple("TIMEOUT", "", "Execution timed out")
            is AgentResult.Interrupted -> Triple("CANCELLED", "", "Execution interrupted")
            is AgentResult.Failed -> Triple("FAIL", "", result.error)
        }
        
        // 11. Update dispatch record
        repository.completeDispatch(
            id = dispatch.id,
            outcome = outcome,
            resultSummary = output.take(1000),
            tokensIn = null,
            tokensOut = null
        )
        
        // 12. Update knowledge confidence based on success
        if (outcome == "OK") {
            knowledge.forEach { activation ->
                try {
                    muninn.reinforce(activation.id, 0.05f, session.workspaceVault)
                } catch (e: Exception) {}
            }
        }
        
        // 13. Emit completion event
        _progress.emit(DispatchProgress(
            dispatchId = dispatch.id,
            sessionId = session.id,
            status = "COMPLETED",
            model = model,
            task = task.take(100),
            outcome = outcome,
            durationMs = durationMs
        ))
        
        return DispatchResult(
            dispatchId = dispatch.id,
            success = outcome == "OK",
            output = output,
            error = error,
            durationMs = durationMs
        )
    }
}

@kotlinx.serialization.Serializable
data class DispatchProgress(
    val dispatchId: String,
    val sessionId: String,
    val status: String, // STARTED, RUNNING, COMPLETED
    val model: String,
    val task: String,
    val outcome: String? = null,
    val durationMs: Long? = null
)
