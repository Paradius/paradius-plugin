package com.paradius.config

import java.io.File
import java.io.PrintStream
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

object Logging {
    
    private var logFile: File? = null
    private var originalOut: PrintStream = System.out
    private var originalErr: PrintStream = System.err
    
    fun setup() {
        val logDir = File("${System.getProperty("user.home")}/.paradius/logs")
        logDir.mkdirs()
        
        val timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd"))
        logFile = File(logDir, "daemon-$timestamp.log")
        
        val fileStream = logFile!!.outputStream()
        
        System.setOut(PrintStream(TeeOutputStream(originalOut, fileStream)))
        System.setErr(PrintStream(TeeOutputStream(originalErr, fileStream)))
    }
    
    fun log(message: String) {
        val timestamp = LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME)
        println("[$timestamp] $message")
    }
}

private class TeeOutputStream(
    private val out1: java.io.OutputStream,
    private val out2: java.io.OutputStream
) : java.io.OutputStream() {
    
    override fun write(b: Int) {
        out1.write(b)
        out2.write(b)
    }
    
    override fun write(b: ByteArray) {
        out1.write(b)
        out2.write(b)
    }
    
    override fun write(b: ByteArray, off: Int, len: Int) {
        out1.write(b, off, len)
        out2.write(b, off, len)
    }
    
    override fun flush() {
        out1.flush()
        out2.flush()
    }
}
