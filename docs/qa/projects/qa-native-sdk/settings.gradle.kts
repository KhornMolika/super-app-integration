pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        // The FSA Super App Native SDK contract (compileOnly). Publish it locally with
        // ./gradlew publishToMavenLocal in super-app/packages/fsa-superapp-miniapp-native-sdk/android,
        // or pass -PcontractRepoUrl=<Nexus maven repo> to use the published one.
        mavenLocal()
        providers.gradleProperty("contractRepoUrl").orNull?.let { repoUrl ->
            maven { url = uri(repoUrl) }
        }
    }
}

rootProject.name = "qa-native-sdk"
