plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.vpnandroid"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.vpnandroid"
        minSdk = 23
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0"
        ndk { abiFilters += listOf("arm64-v8a") }
    }
}

dependencies {
    implementation(files("libs/libXray.aar"))
}
