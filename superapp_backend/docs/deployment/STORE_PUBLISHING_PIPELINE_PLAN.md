# Dedicated Store Publishing Pipeline Plan (`superapp-store-publish`)

Planned CI/CD extension for 1-click automated publishing of verified SuperApp releases to **Google Play Store (Android)** and **Apple App Store / TestFlight (iOS)**, kept separate from internal QA release builds.

---

## 1. Separation of Pipelines
- **`superapp-release-build` (Existing — Internal QA & Direct Distribution):**
  - Produces `app-release.apk` (Backoffice / Telegram / sideloading) and `app-release.aab` in Nexus `apk-releases`.
  - Keeps `super-app/pubspec.yaml` version (`1.0.0+1`) without burning store `versionCode`s.
- **`superapp-store-publish` (Planned — Store Release):**
  - Triggered only from an already-verified official release (e.g. `v1.5.9`) via a **"Publish to Store"** action on Backoffice `/releases` (restricted to `SUPER_ADMIN` / `PLATFORM_ADMIN`).

---

## 2. One-Time Prerequisites
- **Android (Google Play):**
  - Back up the permanent **Android release keystore** (`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) — Google Play locks the upload key after the first `.aab` submission.
  - Upload the **first `.aab` manually once** in Google Play Console to initialize the app listing and first track (Google Play API rejects uploads to a brand-new unpublished listing).
  - Create a **Google Play Service Account JSON** key with release permissions and store it in Jenkins as `google-play-json-key`.
- **iOS (App Store / TestFlight):**
  - Provision a **macOS Jenkins agent** (or macOS runner) with Xcode + CocoaPods — Linux Docker containers cannot compile iOS `.ipa` binaries.
  - Configure **App Store Connect API Key** (`.p8`, Key ID, Issuer ID) and signing certificates / provisioning profiles (e.g., Fastlane `match`).

---

## 3. Implementation Phases

### Phase 1 — Version & Build Number Tracking (Backend + DB)
- Add fields to `super_app_versions`:
  - `storeBuildNumber` (monotonically increasing integer — Play Store and App Store reject duplicate `versionCode` / `CFBundleVersion`)
  - `playStoreTrack` (`internal` | `alpha` | `beta` | `production`)
  - `appStoreStatus` (`NONE` | `TESTFLIGHT` | `IN_REVIEW` | `PUBLISHED`)
  - `storePublishedAt` (`timestamptz`)
- Pass `--build-name="${RELEASE_VERSION#v}"` (e.g. `1.5.9`) and `--build-number="${STORE_BUILD_NUMBER}"` to `flutter build appbundle` / `flutter build ipa` so `pubspec.yaml` never needs manual edits.

### Phase 2 — Fastlane Store Lanes & Jenkinsfile (`Jenkinsfile.superapp-store-publish`)
- **Android Lane (`super-app/android/fastlane/Fastfile`):**
  - Run `tool/sync_miniapps.dart --strict` (`buildType=release`) and fetch `native-sdk-manifest?buildType=release`.
  - Build `.aab` with `flutter build appbundle --release --build-name=... --build-number=...`.
  - Upload via Fastlane `supply` with selectable track (`internal` default → `beta` → `production`) and optional staged rollout percentage.
- **iOS Lane (`super-app/ios/fastlane/Fastfile` on macOS agent):**
  - Run `tool/sync_miniapps.dart --strict` and `pod install` (wiring `iosPods` from `native_sdks.json`).
  - Build `.ipa` (`flutter build ipa --release --build-name=... --build-number=...`) and upload via Fastlane `pilot` (TestFlight) / `deliver` (App Store).
- **Callback:**
  - POST completion status back to `/api/release-assembly/store-publish-callback` to update `super_app_versions` and notify `SUPER_ADMIN` / `PLATFORM_ADMIN` via Telegram and email.

### Phase 3 — Backoffice 1-Click UI (`/releases`)
- Add **"Publish to Store"** button on the Live Official Release card (`v1.5.9`, etc.) with:
  - Platform checkboxes: **Google Play (Android)** / **App Store (iOS)**
  - Track selector: **Internal Testing** / **Closed Beta** / **Production**
  - Live stage progress & store status badge (`Internal Track` / `TestFlight` / `In Review` / `Published`).

---

## 4. Recommended Rollout Order
1. **Android Internal Testing track first** (runs on the existing Linux/Docker Jenkins agent; only requires the Play Console Service Account JSON + release keystore).
2. **iOS TestFlight / App Store** once a macOS build agent is provisioned.
