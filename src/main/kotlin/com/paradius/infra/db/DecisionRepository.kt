package com.paradius.infra.db

import com.paradius.core.session.TracedDecision
import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.transactions.transaction
import java.time.Instant
import java.util.UUID

class DecisionRepository {
    
    fun record(
        sessionId: String,
        dispatchId: String?,
        type: String,
        description: String,
        reasoning: String
    ): TracedDecision {
        val id = UUID.randomUUID().toString()
        val now = Instant.now()
        
        transaction {
            TracedDecisions.insert {
                it[TracedDecisions.id] = id
                it[TracedDecisions.sessionId] = sessionId
                it[TracedDecisions.dispatchId] = dispatchId
                it[timestamp] = now
                it[TracedDecisions.type] = type
                it[TracedDecisions.description] = description
                it[TracedDecisions.reasoning] = reasoning
            }
        }
        
        return TracedDecision(
            id = id,
            sessionId = sessionId,
            dispatchId = dispatchId,
            timestamp = now.toString(),
            type = type,
            description = description,
            reasoning = reasoning
        )
    }
    
    fun getForSession(sessionId: String): List<TracedDecision> {
        return transaction {
            TracedDecisions
                .select { TracedDecisions.sessionId eq sessionId }
                .orderBy(TracedDecisions.timestamp, SortOrder.ASC)
                .map { it.toTracedDecision() }
        }
    }
    
    fun getForDispatch(dispatchId: String): List<TracedDecision> {
        return transaction {
            TracedDecisions
                .select { TracedDecisions.dispatchId eq dispatchId }
                .orderBy(TracedDecisions.timestamp, SortOrder.ASC)
                .map { it.toTracedDecision() }
        }
    }
    
    private fun ResultRow.toTracedDecision() = TracedDecision(
        id = this[TracedDecisions.id],
        sessionId = this[TracedDecisions.sessionId],
        dispatchId = this[TracedDecisions.dispatchId],
        timestamp = this[TracedDecisions.timestamp].toString(),
        type = this[TracedDecisions.type],
        description = this[TracedDecisions.description],
        reasoning = this[TracedDecisions.reasoning]
    )
}
