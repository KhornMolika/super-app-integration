// QA Native SDK: a throwaway Android Native SDK mini app for testing the FSA
// Super App on production (register, test build, new version, rollback).
//
// Build one version of the AAR to upload in the Backoffice:
//   ./gradlew assembleRelease -PsdkVersion=1.0.1
//   -> build/outputs/aar/qa-native-sdk-release.aar
// The version is shown on the SDK's screen, so a phone shows which one is live.

plugins {
    id("com.android.library") version "9.0.1"
}

group = "com.fsa.qa"
version = (findProperty("sdkVersion") as String?) ?: "1.0.0"

android {
    namespace = "com.fsa.qa.nativesdk"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        buildConfigField("String", "SDK_VERSION", "\"${project.version}\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // The Super App provides this contract at runtime; never bundle it.
    compileOnly("com.fsasuperapp:miniapp-native-sdk:1.0.0")
}
