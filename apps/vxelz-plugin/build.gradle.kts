plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.chaquo.python")
}

fun configValue(name: String): String =
    (project.findProperty(name)?.toString() ?: System.getenv(name) ?: "")
        .replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "com.vxelz.plugin"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.vxelz.plugin"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_BASE_URL", "\"\${configValue("PLUGIN_API_BASE_URL")}\"")
        buildConfigField("String", "OVERLAY_API_BASE_URL", "\"\${configValue("PLUGIN_OVERLAY_API_BASE_URL")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
chaquopy {
    defaultConfig {
        version = "3.12"
        pip { install("TikTokLive==7.0.1") }
    }
}
dependencies {
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
}
