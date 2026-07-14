plugins {
    kotlin("jvm") version "2.0.0"
    kotlin("plugin.serialization") version "2.0.0"
    application
}

group = "com.paradius"
version = "3.0.0-alpha"

repositories {
    mavenCentral()
}

dependencies {
    // CLI
    implementation("com.github.ajalt.clikt:clikt:4.4.0")
    
    // Terminal UI
    implementation("com.github.ajalt.mordant:mordant:2.7.0")
    
    // JSON
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.0")
    
    // Coroutines
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.8.0")
    
    // HTTP Server (daemon)
    implementation("io.ktor:ktor-server-core:2.3.9")
    implementation("io.ktor:ktor-server-cio:2.3.9")
    implementation("io.ktor:ktor-server-content-negotiation:2.3.9")
    implementation("io.ktor:ktor-server-websockets:2.3.9")
    
    // HTTP Client (MuninnDB + CLI)
    implementation("io.ktor:ktor-client-core:2.3.9")
    implementation("io.ktor:ktor-client-cio:2.3.9")
    implementation("io.ktor:ktor-client-content-negotiation:2.3.9")
    implementation("io.ktor:ktor-client-websockets:2.3.9")
    implementation("io.ktor:ktor-serialization-kotlinx-json:2.3.9")
    
    // SQL (sessions/dispatches)
    implementation("org.jetbrains.exposed:exposed-core:0.50.0")
    implementation("org.jetbrains.exposed:exposed-jdbc:0.50.0")
    implementation("org.jetbrains.exposed:exposed-java-time:0.50.0")
    implementation("org.xerial:sqlite-jdbc:3.45.0.0")
    
    // Testing
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.0")
    testImplementation("io.ktor:ktor-client-mock:2.3.9")
    testImplementation("io.ktor:ktor-server-test-host:2.3.9")
}

application {
    mainClass.set("com.paradius.MainKt")
}

tasks.jar {
    manifest {
        attributes["Main-Class"] = "com.paradius.MainKt"
    }
    
    from(configurations.runtimeClasspath.get().map { 
        if (it.isDirectory) it else zipTree(it) 
    })
    
    duplicatesStrategy = DuplicatesStrategy.EXCLUDE
    
    archiveFileName.set("paradius.jar")
}

tasks.register<Copy>("install") {
    dependsOn(tasks.jar)
    
    val homeDir = System.getProperty("user.home")
    val installDir = file("$homeDir/.paradius")
    
    doFirst {
        installDir.mkdirs()
    }
    
    from(tasks.jar.get().archiveFile)
    into(installDir)
    
    doLast {
        val launcher = file("$homeDir/.local/bin/paradius")
        launcher.parentFile.mkdirs()
        launcher.writeText("""
            #!/bin/bash
            java -jar "$homeDir/.paradius/paradius.jar" "${'$'}@"
        """.trimIndent())
        launcher.setExecutable(true)
        
        println("Installed to $installDir")
        println("Launcher created at ${launcher.absolutePath}")
        println("")
        println("Add ~/.local/bin to your PATH if not already:")
        println("  export PATH=\"\$HOME/.local/bin:\$PATH\"")
    }
}

kotlin {
    jvmToolchain(17)
}
