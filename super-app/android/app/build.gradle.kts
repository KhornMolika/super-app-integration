import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing. Provide EITHER android/key.properties (gitignored) with
//   storeFile=<path>  storePassword=...  keyAlias=...  keyPassword=...
// OR the env vars ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS,
// ANDROID_KEY_PASSWORD (CI). Without either, release builds fall back to the debug key so
// `flutter run --release` still works locally, unless REQUIRE_RELEASE_SIGNING=true (set by the
// Fastlane build_production lane), in which case the build fails instead of shipping a
// debug-signed "production" APK.
val keystoreProps = Properties().apply {
    val f = rootProject.file("key.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(prop: String, env: String): String? =
    keystoreProps.getProperty(prop)?.takeIf { it.isNotBlank() } ?: System.getenv(env)?.takeIf { it.isNotBlank() }
val releaseStoreFile = signingValue("storeFile", "ANDROID_KEYSTORE_PATH")
val hasReleaseSigning = releaseStoreFile != null &&
    signingValue("storePassword", "ANDROID_KEYSTORE_PASSWORD") != null &&
    signingValue("keyAlias", "ANDROID_KEY_ALIAS") != null &&
    signingValue("keyPassword", "ANDROID_KEY_PASSWORD") != null

android {
    namespace = "com.example.mobile_super_app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "fsasuperappdev.fsa.gov.kh"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName

        // Size optimization: Only compile for active mobile architectures (ARM64 and ARMv7).
        // Not with `flutter build apk --split-per-abi` (it passes -Psplit-per-abi=true): Android
        // refuses ndk abiFilters together with ABI splits, and each split APK has one ABI anyway.
        if (!project.hasProperty("split-per-abi")) {
            ndk {
                abiFilters.addAll(setOf("arm64-v8a", "armeabi-v7a"))
            }
        }
    }

    signingConfigs {
        getByName("debug") {
            // Shared CI & local debug keystore ensures identical signatures across all test builds
            val candidateKeystores = listOfNotNull(
                signingValue("debugStoreFile", "ANDROID_DEBUG_KEYSTORE_PATH")?.let { file(it) },
                System.getenv("GRADLE_USER_HOME")?.let { File(it, "debug.keystore") },
                rootProject.file("../.ci-cache/android/debug.keystore"),
                rootProject.file("app/debug.keystore"),
                rootProject.file("debug.keystore"),
                file("debug.keystore")
            )
            val sharedKey = candidateKeystores.firstOrNull { it.exists() }
            if (sharedKey != null) {
                storeFile = sharedKey
                storePassword = signingValue("debugStorePassword", "ANDROID_DEBUG_STORE_PASSWORD") ?: "android"
                keyAlias = signingValue("debugKeyAlias", "ANDROID_DEBUG_KEY_ALIAS") ?: "androiddebugkey"
                keyPassword = signingValue("debugKeyPassword", "ANDROID_DEBUG_KEY_PASSWORD") ?: "android"

                // Cache into GRADLE_USER_HOME if running in CI container
                System.getenv("GRADLE_USER_HOME")?.let { home ->
                    val dest = File(home, "debug.keystore")
                    if (!dest.exists() && sharedKey.absolutePath != dest.absolutePath) {
                        try {
                            sharedKey.copyTo(dest, overwrite = false)
                        } catch (_: Exception) {}
                    }
                }
            }
        }

        if (hasReleaseSigning) {
            create("release") {
                storeFile = rootProject.file(releaseStoreFile!!)
                storePassword = signingValue("storePassword", "ANDROID_KEYSTORE_PASSWORD")
                keyAlias = signingValue("keyAlias", "ANDROID_KEY_ALIAS")
                keyPassword = signingValue("keyPassword", "ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (hasReleaseSigning) {
                signingConfigs.getByName("release")
            } else {
                if (System.getenv("REQUIRE_RELEASE_SIGNING") == "true") {
                    throw GradleException(
                        "Release signing is required but not configured. Provide android/key.properties " +
                            "or ANDROID_KEYSTORE_PATH/ANDROID_KEYSTORE_PASSWORD/ANDROID_KEY_ALIAS/ANDROID_KEY_PASSWORD."
                    )
                }
                logger.warn("WARNING: release build is signed with the DEBUG key (no release keystore configured)")
                signingConfigs.getByName("debug")
            }
            // Keeps Native SDK entry objects, which are only reached by reflection
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

// Native SDK mini apps in this build. The build writes native_sdks.json (Super App root, shared with the iOS Podfile)
// from the backend's /release-assembly/native-sdk-manifest (Jenkins, or
// build-optimized-apk.ps1 locally): {"repositories": [...], "dependencies": ["g:a:v"]}.
// No file: no Native SDK mini apps, the build is unchanged. Archived or deleted
// mini apps are not in the manifest, so they drop out of the next build.
val nativeSdkManifest: Map<*, *> = rootProject.file("../native_sdks.json").let { f ->
    if (f.exists()) {
        groovy.json.JsonSlurper().parseText(f.readText().removePrefix("\uFEFF")) as? Map<*, *> ?: emptyMap<Any, Any>()
    } else {
        emptyMap<Any, Any>()
    }
}
val nativeSdkRepositories = (nativeSdkManifest["repositories"] as? List<*>).orEmpty().map { it.toString() }
val nativeSdkDependencies = (nativeSdkManifest["dependencies"] as? List<*>).orEmpty().map { it.toString() }
if (nativeSdkDependencies.isNotEmpty()) {
    logger.lifecycle("Native SDK mini apps in this build: ${nativeSdkDependencies.joinToString()}")
}

repositories {
    nativeSdkRepositories.forEach { repoUrl ->
        maven {
            url = uri(repoUrl)
            if (repoUrl.startsWith("http://")) isAllowInsecureProtocol = true
            val nexusUser = System.getenv("NEXUS_USER")
            val nexusPassword = System.getenv("NEXUS_PASSWORD")
            if (!nexusUser.isNullOrBlank() && !nexusPassword.isNullOrBlank()) {
                credentials {
                    username = nexusUser
                    password = nexusPassword
                }
            }
        }
    }
    // Local testing only: an SDK published with `gradlew publishToMavenLocal`
    if (nativeSdkManifest["mavenLocal"] == true) mavenLocal()
}

flutter {
    source = "../.."
}

dependencies {
    nativeSdkDependencies.forEach { implementation(it) }
}
