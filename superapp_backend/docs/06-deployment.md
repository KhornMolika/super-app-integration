# 06 — Deployment & CI/CD

> Infrastructure, Jenkins pipelines, Nexus 3 artifact management, and store publishing guides.

---

## 1. Deployment Guides (Runbooks)

- **[Docker Deployment Guide](./deployment/docker-deployment-guide.md)** — Local & server Docker Compose setup (PostgreSQL, MinIO, Nexus, Backend, Backoffice).
- **[SuperApp Build Guide](./deployment/SUPERAPP_BUILD_GUIDE.md)** — Building the Flutter SuperApp APK/AAB/Web with `tool/sync_miniapps.dart`.
- **[Git Multi-Remote Workflow](./deployment/GIT_MULTI_REMOTE_WORKFLOW.md)** — Syncing `origin` (GitHub) and GitLab remotes (`superapp-backend`, `superapp-manager`, `superapp-mobile`).
- **[Store Publishing Pipeline Plan](./deployment/STORE_PUBLISHING_PIPELINE_PLAN.md)** — Planned `superapp-store-publish` Fastlane lanes for Google Play & Apple App Store / TestFlight.

---

## 2. Jenkins Pipelines (`superapp_backend/ci/jenkins/`)

| Pipeline | Purpose | Output / Target |
|---|---|---|
| `Jenkinsfile.miniapp-validation` | Gate 1 orchestrator for MiniApp validation | Callback to backend |
| `Jenkinsfile.webview-validation` | Validates WebView MiniApp URL, domain & security checks | Validation report |
| `Jenkinsfile.package-validation` | Validates Flutter Package MiniApps (`dart analyze`, tests, secret scan) | `pub-hosted` / report |
| `Jenkinsfile.nativesdk-validation` | Validates Native SDK `.aar` / `.xcframework` binaries | `maven-sdk-hosted` / `cocoapods-specs` |
| `Jenkinsfile.deeplink-validation` | Validates Deep Link URI schemes & store fallback URLs | Validation report |
| `Jenkinsfile.publish-sdks-to-nexus` | Publishes host contract & MiniApp SDK packages | `pub-hosted` / Nexus |
| `Jenkinsfile.superapp-sandbox-build` | Builds and publishes Flutter Web sandbox bundle + `latest.json` | Nexus `superapp-artifacts/superapp-web/` |
| `Jenkinsfile.superapp-test-build` | Compiles `DRAFT`/`TESTING` + `pendingRevision` MiniApps (`buildType=debug`) | `apk-test-builds` (`app-test.apk` + `native_sdks.json`) |
| `Jenkinsfile.superapp-release-build` | Compiles `ACTIVE` MiniApps (`buildType=release`) | `apk-releases` (`.apk`, `.aab`, `native_sdks.json`) & `superapp-artifacts` (`superapp-web`) |
| `Jenkinsfile.superapp-store-publish` | Promotes the current Live official release to Google Play / App Store with separate store version name & build number | Google Play track (`.aab`) / TestFlight or App Store (`.ipa`) |

> **Backend Environment Note:** Set `MOBILE_GIT_BRANCH` (`development` for local/staging, `main` for production) so `CapabilitiesService` syncs `packages/contract/capabilities.json` from the matching SuperApp GitLab branch on startup.

---

## 3. Sonatype Nexus 3 Repositories & Retention

| Repository | Format | Contents | Recommended Cleanup Policy |
|---|---|---|---|
| `superapp-artifacts` | `raw` | `/superapp-web/<version>/superapp-web.tar.gz` + `latest.json` | `superapp-web-7d` (Age `3–7d`, regex `^/?superapp-web/(?!latest\.json$).*`) |
| `apk-test-builds` | `raw` | `/superapp/<version>/*.apk` + `native_sdks.json` | `apk-test-builds-30d` (Age `7–30d`) |
| `apk-releases` | `raw` | Signed production `.apk` / `.aab` | Keep long-term or 180–365d |
| `pub-hosted` | `pub` | Flutter package MiniApps | **No auto-delete** (referenced by lockfiles) |
| `maven-sdk-hosted` | `maven2` | Android `.aar` Native SDK MiniApps | **No auto-delete** |
| `cocoapods-specs` | `cocoapods` | iOS Native SDK podspecs | **No auto-delete** |

> **Scheduled Maintenance Tasks in Nexus:**
> 1. **`Cleanup service`** (`repository.cleanup`) — Daily (`0 0 1 * * ?` UTC) to mark expired components.
> 2. **`Compact default blob store`** (`Admin - Compact blob store`) — Weekly on `default` blob store to physically reclaim disk space.
