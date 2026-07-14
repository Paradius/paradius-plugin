package com.paradius.infra.db

import org.jetbrains.exposed.sql.Table
import org.jetbrains.exposed.sql.javatime.timestamp

object Sessions : Table("sessions") {
    val id = varchar("id", 36)
    val workspace = varchar("workspace", 500)
    val workspaceVault = varchar("workspace_vault", 100)
    val name = varchar("name", 200).nullable()
    val goal = text("goal")
    val status = varchar("status", 20) // RUNNING, PAUSED, INTERRUPTED, COMPLETED, ABORTED
    val startedAt = timestamp("started_at")
    val endedAt = timestamp("ended_at").nullable()
    val feedbackRating = integer("feedback_rating").nullable() // -1, 0, 1
    val feedbackNote = text("feedback_note").nullable()
    
    override val primaryKey = PrimaryKey(id)
}

object Dispatches : Table("dispatches") {
    val id = varchar("id", 36)
    val sessionId = varchar("session_id", 36).references(Sessions.id)
    val parentDispatchId = varchar("parent_dispatch_id", 36).nullable()
    val model = varchar("model", 100)
    val task = text("task")
    val resultSummary = text("result_summary").nullable()
    val startedAt = timestamp("started_at")
    val endedAt = timestamp("ended_at").nullable()
    val durationMs = long("duration_ms").nullable()
    val tokensIn = integer("tokens_in").nullable()
    val tokensOut = integer("tokens_out").nullable()
    val outcome = varchar("outcome", 20) // OK, FAIL, TIMEOUT, CANCELLED
    
    override val primaryKey = PrimaryKey(id)
}

object DispatchEngramsUsed : Table("dispatch_engrams_used") {
    val dispatchId = varchar("dispatch_id", 36).references(Dispatches.id)
    val engramId = varchar("engram_id", 50)
    
    override val primaryKey = PrimaryKey(dispatchId, engramId)
}

object TracedDecisions : Table("traced_decisions") {
    val id = varchar("id", 36)
    val sessionId = varchar("session_id", 36).references(Sessions.id)
    val dispatchId = varchar("dispatch_id", 36).nullable()
    val timestamp = timestamp("timestamp")
    val type = varchar("type", 50) // APPROACH_SELECTED, MODEL_SELECTED, RETRY, etc.
    val description = text("description")
    val reasoning = text("reasoning")
    
    override val primaryKey = PrimaryKey(id)
}
