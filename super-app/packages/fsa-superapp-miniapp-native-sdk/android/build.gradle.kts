// FSA Super App Native SDK contract (Android).
//
// Build:    ./gradlew assembleRelease
// Local:    ./gradlew publishToMavenLocal
// Nexus:    ./gradlew publish -PnexusUrl=<maven repo url> -PnexusUser=<user> -PnexusPassword=<password>
//
// Publish this once to the same Nexus Maven repository as the partner SDKs:
// partner SDKs depend on it, and the Super App resolves it from there.

plugins {
    id("com.android.library") version "9.0.1"
    `maven-publish`
}

group = "com.fsasuperapp"
version = "1.0.0"

android {
    namespace = "com.fsasuperapp.miniapp.native_sdk"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    publishing {
        singleVariant("release") {
            withSourcesJar()
        }
    }
}

publishing {
    publications {
        register<MavenPublication>("release") {
            artifactId = "miniapp-native-sdk"
            afterEvaluate { from(components["release"]) }
        }
    }
    repositories {
        val nexusUrl = findProperty("nexusUrl") as String?
        if (nexusUrl != null) {
            maven {
                name = "nexus"
                url = uri(nexusUrl)
                isAllowInsecureProtocol = nexusUrl.startsWith("http://")
                credentials {
                    username = findProperty("nexusUser") as String?
                    password = findProperty("nexusPassword") as String?
                }
            }
        }
    }
}
