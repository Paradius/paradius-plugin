package com.paradius.infra.db

import org.jetbrains.exposed.sql.Database
import org.jetbrains.exposed.sql.SchemaUtils
import org.jetbrains.exposed.sql.transactions.transaction
import java.io.File

object DatabaseFactory {
    
    fun init(dbPath: String = getDefaultDbPath()) {
        val dbFile = File(dbPath)
        dbFile.parentFile?.mkdirs()
        
        Database.connect(
            url = "jdbc:sqlite:$dbPath",
            driver = "org.sqlite.JDBC"
        )
        
        transaction {
            SchemaUtils.create(
                Sessions,
                Dispatches,
                DispatchEngramsUsed,
                TracedDecisions
            )
        }
    }
    
    private fun getDefaultDbPath(): String {
        val home = System.getProperty("user.home")
        return "$home/.paradius/paradius.sqlite"
    }
}
