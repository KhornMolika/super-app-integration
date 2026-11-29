# QA Native SDK

A throwaway Android Native SDK mini app for testing. Its screen shows the SDK version, the signed-in user's id and whether a sign-in token was received, so a phone shows which version is live.

Prebuilt AARs are in [`../../test-files/`](../../test-files/): `qa-native-sdk-1.0.0.aar` and `qa-native-sdk-1.0.1.aar`.

## Register in the Backoffice

| Field | Value |
| --- | --- |
| Android library (AAR) | `qa-native-sdk-1.0.0.aar` |
| Maven group | `com.fsa.qa` |
| Maven artifact | `qa-native-sdk` |
| Maven version | `1.0.0` |
| Android package | `com.fsa.qa.nativesdk` |
| Bridge class | `QaNativeSdk` |
| iOS fields | Leave empty |

For a new version, Update environment with `qa-native-sdk-1.0.1.aar` and Maven version `1.0.1`.

## Build another version

Needs JDK 17 or later and the Android SDK (set `sdk.dir` in `local.properties`), and the Super App contract in your local Maven repository:

```bash
# once: the contract
cd super-app/packages/fsa-superapp-miniapp-native-sdk/android
./gradlew publishToMavenLocal

# the SDK, any version
cd docs/qa/projects/qa-native-sdk
./gradlew assembleRelease -PsdkVersion=1.0.2
# -> build/outputs/aar/qa-native-sdk-release.aar
```
