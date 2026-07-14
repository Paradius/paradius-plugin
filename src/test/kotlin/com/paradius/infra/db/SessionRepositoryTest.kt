package com.paradius.infra.db

import com.paradius.core.session.SessionStatus
import org.jetbrains.exposed.sql.Database
import org.jetbrains.exposed.sql.SchemaUtils
import org.jetbrains.exposed.sql.transactions.transaction
import kotlin.test.*
import java.io.File

class SessionRepositoryTest {
    
    private lateinit var repository: SessionRepository
    private val testDbPath = "/tmp/paradius-test-${System.currentTimeMillis()}.sqlite"
    
    @BeforeTest
    fun setup() {
        Database.connect("jdbc:sqlite:$testDbPath", "org.sqlite.JDBC")
        transaction {
            SchemaUtils.create(Sessions, Dispatches, DispatchEngramsUsed, TracedDecisions)
        }
        repository = SessionRepository()
    }
    
    @AfterTest
    fun teardown() {
        File(testDbPath).delete()
    }
    
    @Test
    fun `createSession creates session with RUNNING status`() {
        val session = repository.createSession(
            workspace = "/tmp/test",
            goal = "Test goal"
        )
        
        assertEquals(SessionStatus.RUNNING, session.status)
        assertEquals("/tmp/test", session.workspace)
        assertEquals("Test goal", session.goal)
        assertTrue(session.workspaceVault.contains("test"))
    }
    
    @Test
    fun `getSession returns created session`() {
        val created = repository.createSession("/tmp/test", "Test")
        val retrieved = repository.getSession(created.id)
        
        assertNotNull(retrieved)
        assertEquals(created.id, retrieved.id)
        assertEquals(created.goal, retrieved.goal)
    }
    
    @Test
    fun `updateStatus changes session status`() {
        val session = repository.createSession("/tmp/test", "Test")
        
        repository.updateStatus(session.id, SessionStatus.PAUSED)
        
        val updated = repository.getSession(session.id)
        assertEquals(SessionStatus.PAUSED, updated?.status)
    }
    
    @Test
    fun `listSessions filters by workspace`() {
        repository.createSession("/workspace/a", "Goal A")
        repository.createSession("/workspace/b", "Goal B")
        repository.createSession("/workspace/a", "Goal A2")
        
        val sessionsA = repository.listSessions(workspace = "/workspace/a")
        
        assertEquals(2, sessionsA.size)
        assertTrue(sessionsA.all { it.workspace == "/workspace/a" })
    }
    
    @Test
    fun `getActiveSessions returns only RUNNING`() {
        val running = repository.createSession("/tmp/test", "Running")
        val paused = repository.createSession("/tmp/test", "Paused")
        repository.updateStatus(paused.id, SessionStatus.PAUSED)
        
        val active = repository.getActiveSessions()
        
        assertEquals(1, active.size)
        assertEquals(running.id, active.first().id)
    }
    
    @Test
    fun `markAllRunningAsInterrupted updates all running sessions`() {
        repository.createSession("/tmp/a", "A")
        repository.createSession("/tmp/b", "B")
        
        repository.markAllRunningAsInterrupted()
        
        val all = repository.listSessions()
        assertTrue(all.all { it.status == SessionStatus.INTERRUPTED })
    }
}
