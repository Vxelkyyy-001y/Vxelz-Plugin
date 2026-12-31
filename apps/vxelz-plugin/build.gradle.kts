plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun configValue(name: String, fallback: String = ""): String =
    (project.findProperty(name)?.toString()?.takeIf { it.isNotBlank() }
        ?: System.getenv(name)?.takeIf { it.isNotBlank() }
        ?: fallback)
        .replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "com.vxelz.plugin"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.vxelz.plugin"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_BASE_URL", "\"${configValue("PLUGIN_API_BASE_URL", "https://vxelz-plugin.zyuwafiqillah.workers.dev")}\"")
        buildConfigField("String", "OVERLAY_API_BASE_URL", "\"${configValue("PLUGIN_OVERLAY_API_BASE_URL", "https://vxelz-plugin.zyuwafiqillah.workers.dev")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
}
