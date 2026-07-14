package com.paradius.core.session

import com.paradius.core.knowledge.LearningEngine
import com.paradius.infra.db.SessionRepository
import com.paradius.infra.muninn.MuninnClient
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.serialization.Serializable

@Serializable
sealed class SessionEvent {
    abstract val sessionId: String
}

@Serializable
data class SessionStarted(
    override val sessionId: String,
    val goal: String
) : SessionEvent()

@Serializable
data class SessionPaused(
    override val sessionId: String
) : SessionEvent()

@Serializable
data class SessionResumed(
    override val sessionId: String,
    val correction: String?
) : SessionEvent()

@Serializable
data class SessionCompleted(
    override val sessionId: String
) : SessionEvent()

@Serializable
data class SubtaskStarted(
    override val sessionId: String,
    val subtaskId: String,
    val task: String
) : SessionEvent()

@Serializable
data class SubtaskProgress(
    override val sessionId: String,
    val subtaskId: String,
    val progress: Float,
    val message: String
) : SessionEvent()

@Serializable
data class SubtaskCompleted(
    override val sessionId: String,
    val subtaskId: String,
    val outcome: String
) : SessionEvent()


class SessionManager(
    private val repository: SessionRepository,
    private val muninn: MuninnClient,
    private val learningEngine: LearningEngine
) {
    private val _events = MutableSharedFlow<SessionEvent>(replay = 0)
    val events: SharedFlow<SessionEvent> = _events
    
    suspend fun startSession(
        workspace: String,
        goal: String,
        name: String? = null
    ): Session {
        val session = repository.createSession(
            workspace = workspace,
            goal = goal,
            name = name
        )
        
        // Seed workspace knowledge if first session for this workspace
        val existingSessions = repository.listSessions(workspace = workspace)
        if (existingSessions.size <= 1) {
            learningEngine.seedWorkspaceKnowledge(workspace, session.workspaceVault)
        }
        
        // Activate relevant knowledge
        try {
            muninn.activate(
                context = listOf(goal),
                limit = 10,
                vault = session.workspaceVault
            )
        } catch (e: Exception) {
            // Vault might not exist yet, that's ok
        }
        
        _events.emit(SessionStarted(session.id, goal))
        
        return session
    }
    
    fun getSession(id: String): Session? {
        return repository.getSession(id)
    }
    
    fun listSessions(workspace: String? = null): List<Session> {
        return repository.listSessions(workspace = workspace)
    }
    
    fun getActiveSessions(workspace: String? = null): List<Session> {
        return repository.getActiveSessions(workspace)
    }
    
    suspend fun pauseSession(id: String) {
        repository.updateStatus(id, SessionStatus.PAUSED)
        _events.emit(SessionPaused(id))
    }
    
    suspend fun resumeSession(id: String, correction: String? = null) {
        repository.updateStatus(id, SessionStatus.RUNNING)
        
        // If there's a correction, record it as a decision
        correction?.let {
            muninn.recordDecision(
                decision = "User correction applied",
                rationale = it,
                vault = getSession(id)?.workspaceVault ?: "global"
            )
        }
        
        _events.emit(SessionResumed(id, correction))
    }
    
    suspend fun abortSession(id: String) {
        repository.updateStatus(id, SessionStatus.ABORTED)
    }
    
    suspend fun completeSession(id: String) {
        repository.updateStatus(id, SessionStatus.COMPLETED)
        _events.emit(SessionCompleted(id))
    }
    
    suspend fun recordFeedback(id: String, rating: Int, note: String?) {
        repository.recordFeedback(id, rating, note)
        learningEngine.applySessionFeedback(id, rating, note)
    }
    
    fun markAllRunningAsInterrupted() {
        repository.markAllRunningAsInterrupted()
    }
}
