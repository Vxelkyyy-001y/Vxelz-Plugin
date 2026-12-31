plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
fun configValue(name: String): String =
    (project.findProperty(name)?.toString() ?: System.getenv(name) ?: "")
        .replace("\\", "\\\\").replace("\"", "\\\"")
android {
    namespace = "com.vxelz.voxellivekey"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.vxelz.voxellivekey"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_BASE_URL", "\"\${configValue("PLUGIN_API_BASE_URL")}\"")
        buildConfigField("String", "ADMIN_KEY", "\"\${configValue("VOXELLIVE_KEY_ADMIN_KEY")}\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
