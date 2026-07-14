package com.paradius.infra.db

import com.paradius.core.session.Dispatch
import com.paradius.core.session.Session
import com.paradius.core.session.SessionStatus
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.SqlExpressionBuilder.eq
import org.jetbrains.exposed.sql.transactions.transaction
import java.time.Instant
import java.util.UUID

class SessionRepository {
    
    fun createSession(
        workspace: String,
        goal: String,
        name: String? = null
    ): Session {
        val id = UUID.randomUUID().toString()
        val now = Instant.now()
        val vaultName = "workspace-${workspace.substringAfterLast("/").lowercase()}"
        
        transaction {
            Sessions.insert {
                it[Sessions.id] = id
                it[Sessions.workspace] = workspace
                it[workspaceVault] = vaultName
                it[Sessions.name] = name
                it[Sessions.goal] = goal
                it[status] = SessionStatus.RUNNING.name
                it[startedAt] = now
            }
        }
        
        return Session(
            id = id,
            workspace = workspace,
            workspaceVault = vaultName,
            name = name,
            goal = goal,
            status = SessionStatus.RUNNING,
            startedAt = now.toString()
        )
    }
    
    fun getSession(id: String): Session? {
        return transaction {
            Sessions.select { Sessions.id eq id }
                .map { it.toSession() }
                .firstOrNull()
        }
    }
    
    fun listSessions(
        workspace: String? = null,
        status: SessionStatus? = null,
        limit: Int = 50
    ): List<Session> {
        return transaction {
            var query = Sessions.selectAll()
            
            workspace?.let {
                query = query.andWhere { Sessions.workspace eq it }
            }
            status?.let {
                query = query.andWhere { Sessions.status eq it.name }
            }
            
            query.orderBy(Sessions.startedAt, SortOrder.DESC)
                .limit(limit)
                .map { it.toSession() }
        }
    }
    
    fun getActiveSessions(workspace: String? = null): List<Session> {
        return listSessions(
            workspace = workspace,
            status = SessionStatus.RUNNING
        )
    }
    
    fun updateStatus(id: String, status: SessionStatus) {
        transaction {
            Sessions.update({ Sessions.id eq id }) {
                it[Sessions.status] = status.name
                if (status in listOf(SessionStatus.COMPLETED, SessionStatus.ABORTED)) {
                    it[endedAt] = Instant.now()
                }
            }
        }
    }
    
    fun recordFeedback(id: String, rating: Int, note: String?) {
        transaction {
            Sessions.update({ Sessions.id eq id }) {
                it[feedbackRating] = rating
                it[feedbackNote] = note
            }
        }
    }
    
    fun markInterrupted(id: String) {
        updateStatus(id, SessionStatus.INTERRUPTED)
    }
    
    fun markAllRunningAsInterrupted() {
        transaction {
            Sessions.update({ Sessions.status eq SessionStatus.RUNNING.name }) {
                it[status] = SessionStatus.INTERRUPTED.name
            }
        }
    }
    
    // Dispatch methods
    
    fun createDispatch(
        sessionId: String,
        model: String,
        task: String,
        parentDispatchId: String? = null
    ): Dispatch {
        val id = UUID.randomUUID().toString()
        val now = Instant.now()
        
        transaction {
            Dispatches.insert {
                it[Dispatches.id] = id
                it[Dispatches.sessionId] = sessionId
                it[Dispatches.parentDispatchId] = parentDispatchId
                it[Dispatches.model] = model
                it[Dispatches.task] = task
                it[startedAt] = now
                it[outcome] = "RUNNING"
            }
        }
        
        return Dispatch(
            id = id,
            sessionId = sessionId,
            parentDispatchId = parentDispatchId,
            model = model,
            task = task,
            startedAt = now.toString(),
            outcome = "RUNNING"
        )
    }
    
    fun completeDispatch(
        id: String,
        outcome: String,
        resultSummary: String?,
        tokensIn: Int?,
        tokensOut: Int?
    ) {
        val now = Instant.now()
        transaction {
            val dispatch = Dispatches.select { Dispatches.id eq id }.firstOrNull()
            val startedAt = dispatch?.get(Dispatches.startedAt)
            val durationMs = startedAt?.let { 
                now.toEpochMilli() - it.toEpochMilli() 
            }
            
            Dispatches.update({ Dispatches.id eq id }) {
                it[Dispatches.outcome] = outcome
                it[Dispatches.resultSummary] = resultSummary
                it[endedAt] = now
                it[Dispatches.durationMs] = durationMs
                it[Dispatches.tokensIn] = tokensIn
                it[Dispatches.tokensOut] = tokensOut
            }
        }
    }
    
    fun recordEngramsUsed(dispatchId: String, engramIds: List<String>) {
        transaction {
            engramIds.forEach { engramId ->
                DispatchEngramsUsed.insert {
                    it[DispatchEngramsUsed.dispatchId] = dispatchId
                    it[DispatchEngramsUsed.engramId] = engramId
                }
            }
        }
    }
    
    fun getEngramsUsedInSession(sessionId: String): List<String> {
        return transaction {
            (Dispatches innerJoin DispatchEngramsUsed)
                .select { Dispatches.sessionId eq sessionId }
                .map { it[DispatchEngramsUsed.engramId] }
                .distinct()
        }
    }
    
    private fun ResultRow.toSession() = Session(
        id = this[Sessions.id],
        workspace = this[Sessions.workspace],
        workspaceVault = this[Sessions.workspaceVault],
        name = this[Sessions.name],
        goal = this[Sessions.goal],
        status = SessionStatus.valueOf(this[Sessions.status]),
        startedAt = this[Sessions.startedAt].toString(),
        endedAt = this[Sessions.endedAt]?.toString(),
        feedbackRating = this[Sessions.feedbackRating],
        feedbackNote = this[Sessions.feedbackNote]
    )
}
