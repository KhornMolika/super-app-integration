# Super App Build & Harbor Release Guide

This document defines the official procedure for building, testing, and pushing the three core SuperApp container images to the Harbor registry (`registry.fintechcenterfsa.com`), running TypeORM database migrations, and executing rolling restarts on the Kubernetes cluster (`super-app` namespace).

> [!IMPORTANT]
> **Core Architectural Targets & Tag Policy**:
> - **Architecture Target**: All images **MUST** be built for `--platform linux/amd64` (Cluster worker nodes run on `x86_64/amd64`).
> - **Tag Policy**: Container tags are **always `:latest`** (`:migrator` for the database migration initContainer). Kubernetes deployments use `imagePullPolicy: Always` and automatically pull the updated `:latest` tag upon rollout.

---

## Quick Reference: Targeted Build & Push Matrix

All commands run pre-flight quality checks (Jest unit tests, TypeScript typechecks, linting) before building to guarantee zero broken images reach production.

| Component | Target Alias | Harbor Image & Tag | PowerShell Command | pnpm Shortcut (from `superapp_backend/`) |
| :--- | :--- | :--- | :--- | :--- |
| **All Components** | `all` | *All 3 images sequentially* | `.\scripts\publish-containers-to-harbor.ps1 -Target all` | `pnpm publish:containers` |
| **Backend API & Migrator** | `backend` *(or `api`)* | `super-app/backend:latest`<br>`super-app/backend:migrator` | `.\scripts\publish-containers-to-harbor.ps1 -Target backend` | `pnpm publish:backend` |
| **Backoffice Manager** | `frontend` *(or `manager`, `backoffice`)* | `super-app/manager-client:latest` | `.\scripts\publish-containers-to-harbor.ps1 -Target frontend` | `pnpm publish:frontend` |
| **/preview/ client (nginx)** | `mobile` *(or `client`)* | `super-app/client:latest` | `.\scripts\publish-containers-to-harbor.ps1 -Target mobile` | `pnpm publish:mobile` |

---

## 1. Automated Pre-Flight Release Script (`scripts/publish-containers-to-harbor.ps1`)

The release script is located at `scripts/publish-containers-to-harbor.ps1` at the monorepo root.

### Sequential Execution Policy
Docker builds run **sequentially by default** rather than concurrently. This prevents CPU core thrashing (100% saturation) and memory exhaustion (OOM) on development machines when running SWC, Dart, and Jest compilers simultaneously. It also ensures **fail-fast safety**: if unit tests fail, the build halts immediately before wasting time building frontend images.

### Command Examples:

```powershell
# 1. Build and push ALL three containers (Sequential):
.\scripts\publish-containers-to-harbor.ps1 -Target all

# 2. Build and push ONLY Backend (NestJS runtime + DB migrator):
.\scripts\publish-containers-to-harbor.ps1 -Target backend

# 3. Build and push ONLY Backoffice Frontend (Next.js):
.\scripts\publish-containers-to-harbor.ps1 -Target frontend

# 4. Build and push ONLY the /preview/ client (nginx; the web app itself comes from Jenkins through the backend):
.\scripts\publish-containers-to-harbor.ps1 -Target mobile

# Dry Run / Test build locally without pushing to Harbor:
.\scripts\publish-containers-to-harbor.ps1 -Target backend -SkipPush

# Emergency bypass tests:
.\scripts\publish-containers-to-harbor.ps1 -Target backend -SkipTests
```

---

## 2. One-Time Harbor Registry Authentication

Before running Docker commands, ensure your local Docker daemon is authenticated with Harbor:

```bash
docker login registry.fintechcenterfsa.com
```
*Prompt: Enter your Harbor username / robot account token.*

---

## 3. Manual Docker Build & Push Fallback

If you need to run standard Docker CLI commands manually without the script:

### A. Backend API & Database Migrator
```bash
cd superapp_backend

# 1. Build & push NestJS Runtime API (port 3000)
docker build --platform linux/amd64 \
  -t registry.fintechcenterfsa.com/super-app/backend:latest \
  .
docker push registry.fintechcenterfsa.com/super-app/backend:latest

# 2. Build & push Database Migrator (Kubernetes initContainer)
docker build --platform linux/amd64 \
  --target migrator \
  -t registry.fintechcenterfsa.com/super-app/backend:migrator \
  .
docker push registry.fintechcenterfsa.com/super-app/backend:migrator
```

### B. Backoffice Manager (`super-app-manager-client`)
> [!WARNING]
> `NEXT_PUBLIC_*` variables are inlined into JavaScript assets at build time. All 11 arguments must be passed explicitly:

```bash
cd superapp_backoffice

docker build --platform linux/amd64 \
  --build-arg NEXT_PUBLIC_API_URL=https://app.fintechcenterfsa.com/api \
  --build-arg NEXT_PUBLIC_SOCKET_URL=https://app.fintechcenterfsa.com \
  --build-arg NEXT_PUBLIC_ENVIRONMENT=PROD \
  --build-arg NEXT_PUBLIC_NEXUS_URL=https://app.fintechcenterfsa.com/nexus \
  --build-arg NEXT_PUBLIC_MINIO_URL=https://app.fintechcenterfsa.com/api/storage \
  --build-arg NEXT_PUBLIC_JENKINS_URL=https://app.fintechcenterfsa.com/jenkins \
  --build-arg NEXT_PUBLIC_MOBILE_GIT_REPO_URL=https://git.fintechcenterfsa.com/frontend/super-app.git \
  --build-arg NEXT_PUBLIC_SUPERAPP_GIT_REPO_URL=https://git.fintechcenterfsa.com/frontend/super-app.git \
  --build-arg NEXT_PUBLIC_SUPERAPP_SANDBOX_URL=/superapp-sandbox/index.html \
  --build-arg NEXT_PUBLIC_PREVIEW_ENABLED=true \
  --build-arg NEXT_PUBLIC_PREVIEW_ALLOW_LOCALHOST=false \
  --build-arg NEXT_PUBLIC_PREVIEW_REQUIRE_HTTPS=true \
  --build-arg NEXT_PUBLIC_PREVIEW_SESSION_TIMEOUT=3600 \
  -t registry.fintechcenterfsa.com/super-app/manager-client:latest \
  .
docker push registry.fintechcenterfsa.com/super-app/manager-client:latest
```

### C. Web Super App at /preview/ (`super-app-client`)

This image holds no app files. nginx passes `/preview/*` to the backend
(`super-app-backend-svc:3000/superapp-web/`), which serves the newest web build
published to Nexus (`superapp-artifacts/superapp-web/latest.json`). Every
successful `superapp-test-build` publishes one, built from the same source, mini
apps and version as its APK (response header `X-SuperApp-Version`), so the phone,
the Backoffice preview and `/preview/` always show the same Super App version.
`superapp-sandbox-build` is now only for a manual web-only rebuild. The Backoffice device preview
(`/superapp-sandbox/`) shows the same build. Both update about a minute after
each Jenkins build, with no image rebuild. Rebuild this image only when
`super-app/Dockerfile` or `super-app/docker/nginx.conf.template` changes.

```bash
cd super-app

docker build --platform linux/amd64 \
  -t registry.fintechcenterfsa.com/super-app/client:latest \
  .
docker push registry.fintechcenterfsa.com/super-app/client:latest
```

If the backend Service has another name, set `SUPERAPP_WEB_UPSTREAM`
(default `http://super-app-backend-svc:3000`) on the `super-app-client` deployment.

To publish a new web build by hand: run the Jenkins job `superapp-sandbox-build`
(`PUBLISH_TO_NEXUS` is on by default). Check what is served with
`curl https://app.fintechcenterfsa.com/preview/ -I` (header `X-SuperApp-Web-Build`).

---

## 4. Kubernetes Rolling Deployment & Status Verification

Because all Kubernetes deployments specify `imagePullPolicy: Always`, triggering a rollout restart immediately pulls the newly published `:latest` and `:migrator` images:

```bash
# 1. Trigger rolling restart on Kubernetes deployments:
kubectl rollout restart deployment/super-app-backend -n super-app
kubectl rollout restart deployment/super-app-manager-client -n super-app
kubectl rollout restart deployment/super-app-client -n super-app

# 2. Monitor rollout status until healthy:
kubectl rollout status deployment/super-app-backend -n super-app
kubectl rollout status deployment/super-app-manager-client -n super-app
kubectl rollout status deployment/super-app-client -n super-app
```

---

## 5. Live Production Endpoints

| Component | Route / Endpoint | Description |
| :--- | :--- | :--- |
| **Backoffice Manager** | `https://app.fintechcenterfsa.com/` | SuperApp Backoffice Portal |
| **Backend REST & WS** | `https://app.fintechcenterfsa.com/api/` | NestJS Core Platform API |
| **Flutter Web Preview** | `https://app.fintechcenterfsa.com/preview/` | Interactive SuperApp Client |
| **Nexus Registry** | `https://app.fintechcenterfsa.com/nexus/` | Package & SDK Artifact Repository |
| **Jenkins CI/CD** | `https://app.fintechcenterfsa.com/jenkins/` | Pipeline Automation Engine (Test builds only) |
| **Harbor Registry** | `https://registry.fintechcenterfsa.com/` | Container Image Registry (`super-app` project) |

---

## Troubleshooting: Active MiniApp Missing from Release / Test Build

If a live or testing Flutter miniapp shows `"<App> is not in this Super App build, so this is a capability simulator"` on mobile, check these exact invariants in order:

1. **Lifecycle & Entity Getters (`app-status.ts`, `build-miniapps.service.ts`)**:
   - `lifecycleOf({ appStatus: 'DRAFT', stage: 'ACTIVE' })` must return `'ACTIVE'` (never fall back to `'DRAFT'`).
   - When `BuildMiniAppsService.plan()` builds `effectiveApp` for a `TESTING` / `TEST_PASSED` `pendingRevision`, never strip `MiniApp.prototype` getters via `{ ...app }` without explicitly preserving `lifecycleStatus: app.lifecycleStatus` and `buildStatus: app.buildStatus` — otherwise `buildExclusionReason` sees `undefined` (`"no stage is not part of a test build"`).
2. **Release vs Test Callback & Download Routing (`release-assembly-verification.service.ts`, `apk-download.controller.ts`)**:
   - `superapp-test-build` compiles with `BUILD_TYPE=release` (AOT lean ARM64) and uploads to `apk-test-builds`. Always pass `miniAppSet: params.MINIAPP_SET` and check `body.miniAppSet === 'release' || body.repoName === 'apk-releases'` so test builds never get `type=release` download URLs (and release builds never overwrite `ACTIVE` apps to `TESTING` or `BUILD_FAILED`).
   - `ApkDownloadController` (`type=release`) must never fall back to `superapp-test.apk`.
   - `monitorJenkinsReleaseBuild` must poll `jobName: 'superapp-release-build'`.
3. **Version Constraint & Package Name (`miniapp-dependency.util.ts`, `miniapp-registry.render.ts`)**:
   - `normalizeVersionConstraint()` must strip leading `v` (e.g. `v1.0.0` → `^1.0.0`) before `SAFE_VERSION` validation.
   - `canonicalPackageNameOf()` must check `nexusPublishedPackage`, `packageName`, `gitUrl`, and `appId` before `name`.
   - Packages with custom entry widgets (e.g. `ma_flutter_trust_regulator` → `TrustRegulatorAppEntry`) must be mapped in `FIXED_ENTRIES` or `integrationConfig.entryPoint`, and export `typedef MiniAppEntry = ...;` for compatibility.
4. **Jenkins Fail-Fast & Artifact Naming (`Jenkinsfile.superapp-release-build`, `Jenkinsfile.superapp-test-build`, `sync_miniapps.dart`)**:
   - Both Jenkinsfiles run `sync_miniapps.dart --strict` and fail (`exit 1`) on missing `sync_miniapps.dart` or non-200 `build-miniapps` responses instead of silently building stale committed `pubspec.yaml`.
   - `Jenkinsfile.superapp-release-build` must upload both `superapp-release-${RELEASE_VERSION}.apk` and `app-release.apk`, and `write-git-config.js` must read `c.repoUrl || c.repositoryUrl`.
5. **Web Preview Caching (`superapp-web.controller.ts`, `superapp_backoffice/public/superapp-sandbox`)**:
   - Non-HTML Flutter Web assets (`main.dart.js`, `flutter_bootstrap.js`) must return `Cache-Control: no-store, no-cache, must-revalidate, private` and `CDN-Cache-Control: no-store` to bypass Cloudflare's 4-hour `.js` cache (while keeping `Cache-Control: no-cache` on `index.html`).
   - Ensure no static `superapp_backoffice/public/superapp-sandbox/` directory shadows `src/app/superapp-sandbox/[[...path]]/route.ts`.
