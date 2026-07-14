package com.paradius

import com.paradius.cli.createCli
import com.paradius.config.ConfigLoader
import com.paradius.config.Logging
import com.paradius.core.knowledge.LearningEngine
import com.paradius.core.session.DecisionTracer
import com.paradius.core.session.DispatchOrchestrator
import com.paradius.core.session.SessionManager
import com.paradius.daemon.DaemonServer
import com.paradius.infra.db.DatabaseFactory
import com.paradius.infra.db.DecisionRepository
import com.paradius.infra.db.SessionRepository
import com.paradius.infra.muninn.MuninnClient

fun main(args: Array<String>) {
    if (args.firstOrNull() == "daemon") {
        startDaemon()
    } else {
        createCli().main(args)
    }
}

private fun startDaemon() {
    Logging.setup()
    Logging.log("Starting Paradius daemon...")
    
    val config = ConfigLoader.load()
    Logging.log("Config loaded: port=${config.daemon.port}, muninn=${config.muninn.url}")
    
    DatabaseFactory.init()
    Logging.log("Database initialized")
    
    val muninn = MuninnClient(config.muninn)
    val sessionRepository = SessionRepository()
    val decisionRepository = DecisionRepository()
    val tracer = DecisionTracer(decisionRepository)
    val learningEngine = LearningEngine(muninn, sessionRepository)
    val sessionManager = SessionManager(sessionRepository, muninn, learningEngine)
    val orchestrator = DispatchOrchestrator(config, sessionRepository, muninn, tracer)
    
    kotlinx.coroutines.runBlocking {
        if (muninn.healthCheck()) {
            Logging.log("MuninnDB connected")
        } else {
            Logging.log("WARNING: MuninnDB not available at ${config.muninn.url}")
        }
    }
    
    val server = DaemonServer(
        config = config,
        muninn = muninn,
        sessionManager = sessionManager,
        orchestrator = orchestrator,
        learningEngine = learningEngine,
        decisionRepository = decisionRepository
    )
    
    Logging.log("Daemon ready on port ${config.daemon.port}")
    server.startAndWait()
}
