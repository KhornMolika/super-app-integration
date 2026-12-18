# Store Publishing Pipeline (`superapp-store-publish`)

CI/CD flow for promoting a verified official SuperApp release to **Google Play Store (Android)** and **Apple App Store / TestFlight (iOS)**, kept separate from internal QA/release builds.

---

## 1. Separation of Pipelines and Versions

- **`superapp-release-build` (Internal official release — QA & direct distribution):**
  - Produces `app-release.apk` (Backoffice / Telegram / sideloading), `app-release.aab`, `native_sdks.json` and the web bundle in Nexus.
  - Advances the internal release sequence (`v1.0.0` → `v1.1.0` → … → `v2.0.0`) kept in `superapp_capabilities.superAppVersion`.
- **`superapp-store-publish` (Store release):**
  - Triggered only from the current Live verified official release via **Store publishing** on Backoffice `/releases` (restricted to `SUPER_ADMIN` / `PLATFORM_ADMIN`, permission `super_app:manage`).
  - **Store versioning is independent from internal release tags.** Internal `v2.0.0` can be published as store `1.0.0` build `1`.
    - `storeVersionName`: marketing version shown by stores (`x.y.z`, e.g. `1.0.0`). First publish defaults to `1.0.0`; later publishes default to the platform's previous store version and can be changed explicitly.
    - `storeBuildNumber`: monotonically increasing integer per platform (Play `versionCode` / Apple `CFBundleVersion`), allocated by the backend and never reused. The first submission on each platform is build `1`.
  - Passes `--build-name="${STORE_VERSION_NAME}"` and `--build-number="${STORE_BUILD_NUMBER}"` to `flutter build appbundle` / `flutter build ipa` so `pubspec.yaml` never needs manual edits.
  - Store publish checks out the exact Git commit SHA recorded on the Live official release (`SOURCE_RELEASE_REF`), not a moving branch tip. Releases without a recorded source commit are blocked until a new official release is built.
  - Submissions are stored in `superapp_store_releases` (one row per platform submission) with `sourceReleaseVersion`, `storeVersionName`, `storeBuildNumber`, `track`, `playStoreTrack`, `appStoreStatus`, stage state, timestamps, queue id and error message.

---

## 2. One-Time Prerequisites

- **Android (Google Play):**
  - Back up the permanent **Android release keystore** (`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) — Google Play locks the upload key after the first `.aab` submission. The store pipeline sets `REQUIRE_RELEASE_SIGNING=true` and fails rather than shipping a debug-signed AAB.
  - On Jenkins, either bind the keystore as a secret file credential (`ANDROID_KEYSTORE_CREDENTIALS_ID` job parameter, recommended) or configure the four `ANDROID_KEYSTORE_*` env vars on the agent.
  - Upload the **first `.aab` manually once** in Google Play Console to initialize the app listing and first track (Google Play API rejects uploads to a brand-new unpublished listing).
  - Create a **Google Play Service Account JSON** key with release permissions and store it in Jenkins as secret file credential `google-play-json-key` (overridable with `PLAY_SERVICE_ACCOUNT_CREDENTIALS_ID`).
  - Jenkins agent needs `fastlane` installed for the upload step (Flutter compile runs in the Docker image as in the release build).
- **iOS (App Store / TestFlight):**
  - Provision a **macOS Jenkins agent** (or macOS runner) with Xcode + CocoaPods + Fastlane — Linux Docker containers cannot compile iOS `.ipa` binaries. The pipeline fails clearly if `PLATFORM=IOS` runs on a non-macOS agent. The job should be pinned to a macOS node (e.g. label `macos`) when enabling iOS.
  - Configure the **App Store Connect API Key**: store the `.p8` file in Jenkins as secret file credential `app-store-connect-api-key` (overridable with `APP_STORE_CONNECT_API_KEY_CREDENTIALS_ID`), and provide `APP_STORE_CONNECT_KEY_ID` / `APP_STORE_CONNECT_ISSUER_ID` as job parameters or environment values. The iOS Fastfile passes `app_store_connect_api_key(...)` to `pilot` (TestFlight) / `deliver` (App Store review submission).
  - Install the Apple Distribution signing certificate and provisioning profile (or use Fastlane `match`) in the macOS agent's login keychain so `flutter build ipa` can sign the archive.

---

## 3. Implemented Pieces

### Backend + DB
- Migration `1797300000000-CreateSuperAppStoreReleases.ts` creates `superapp_store_releases` with a unique `(platform, storeBuildNumber)` index and live-update triggers.
- `StorePublishService` validates that the source is the current Live official release, allocates the next per-platform build number transactionally (retrying on unique conflicts), defaults store version/build (`1.0.0`, `1`), rejects concurrent in-progress submissions for the same source/platform/version, triggers Jenkins, handles the completion callback, and notifies `SUPER_ADMIN` / `PLATFORM_ADMIN` via Telegram/in-app + email.
- Endpoints (under `/api/release-assembly`):
  - `GET store-releases` — recent submissions plus defaults/next build numbers for Android and iOS.
  - `POST store-publish` — body `{ platform, storeVersionName?, sourceReleaseVersion?, track? }`; permission `super_app:manage`.
  - `POST store-publish-callback` — callback-token protected Jenkins completion callback.

### Jenkins / Fastlane
- `Jenkinsfile.superapp-store-publish`: checks out the Super App, runs `sync_miniapps.dart` (`buildType=release`), fetches `native-sdk-manifest?buildType=release` and private repo credentials, compiles with store `--build-name`/`--build-number`, and uploads.
- Android upload lane: `super-app/android/fastlane/Fastfile` lane `deploy_store` uses `supply` with selectable track (`internal` default, `alpha`, `beta`, `production`).
- iOS upload lane: `super-app/ios/fastlane/Fastfile` lane `deploy_store` uses `pilot` (TestFlight) or `deliver` (App Store review submission).
- Callback posts final status to `/api/release-assembly/store-publish-callback`.

### Backoffice `/releases`
- `StorePublishPanel` shows the live official source release, Android/iOS selector, editable store marketing version, auto build number, track/destination selector, submit button and recent store submissions with statuses/errors (live refreshed via the `release` topic).
- Store version/build fields are clearly separate from the internal release tag; first publish shows `1.0.0 (1)`.

---

## 4. Recommended Rollout Order
1. **Android Internal Testing track first** (runs on the existing Linux/Docker Jenkins agent; only requires the Play Console Service Account JSON + release keystore).
2. **iOS TestFlight / App Store** once a macOS build agent is provisioned and the Jenkins job is pinned to it.
