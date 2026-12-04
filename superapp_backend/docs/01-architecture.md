# 01 — Architecture

> High-level architecture of the **FSA SuperApp Platform** (Non-Bank Financial Services Authority / FinTech Center).  
> For deep-dive specifications and historical benchmarks, see [SUPERAPP_MASTER_SPECIFICATION.md](./architecture/SUPERAPP_MASTER_SPECIFICATION.md) and [EVALUATION-FSA-SUPERAPP-VS-ENTERPRISE-SUPERAPPS.md](./architecture/EVALUATION-FSA-SUPERAPP-VS-ENTERPRISE-SUPERAPPS.md).

---

## 1. Platform Overview

The FSA SuperApp Platform enables regulators, departments, and approved partners to build, validate, govern, and distribute **MiniApps** inside an integrated **Flutter SuperApp** host across Mobile (Android/iOS) and Web.

```mermaid
flowchart LR
  Dev["MiniApp Developers"] -->|"Register & Submit (Backoffice)"| BO["Next.js 16 Backoffice<br/>(superapp_backoffice)"]
  BO -->|"REST API + JWT"| BE["NestJS Backend<br/>(superapp_backend)"]
  BE --> PG[("PostgreSQL<br/>(TypeORM)")]
  BE --> MinIO[("MinIO / S3<br/>(superapp-storage)")]
  BE -->|"Trigger Pipelines"| JK["Jenkins CI/CD"]
  JK -->|"Gate 1 Scan / Gate 2 Build"| BE
  JK -->|"Publish Artifacts & APKs"| NX["Sonatype Nexus 3<br/>(apk-test-builds, apk-releases,<br/>pub-hosted, maven-sdk-hosted,<br/>cocoapods-specs, superapp-artifacts)"]
  BE -->|"Catalog, Auth, Tokens"| MOB["Flutter SuperApp Host<br/>(super-app)"]
  MOB -->|"Runs MiniApps"| MA["WebView / Flutter Package /<br/>Native SDK / Deep Link"]
```

---

## 2. Core Repositories & Components

| Component | Path | Tech Stack | Role |
|---|---|---|---|
| **Mobile Host** | `super-app/` | Flutter / Dart, Riverpod, `go_router` | End-user SuperApp container, MiniApp launcher, capability bridge, sandbox tester |
| **Backend API** | `superapp_backend/` | NestJS, TypeORM, PostgreSQL, MinIO | Governance workflows, RBAC, capability gatekeeper, CI/CD orchestration, Nexus/GitLab integrations |
| **Admin Backoffice** | `superapp_backoffice/` | Next.js 16 (App Router), React, Tailwind CSS v4 | Admin & developer portal: MiniApp registration, security review, releases, RBAC, settings |
| **Sample MiniApps** | `superapp-miniapps/` | Next.js / Flutter / Native Android & iOS | Reference MiniApps (`ma_webview_banking`, Flutter packages, Native SDK `.aar` / `.xcframework`) |
| **Artifact Registry** | Nexus 3 | Sonatype Nexus Repository | Hosts `apk-test-builds`, `apk-releases`, `superapp-artifacts` (`superapp-web`), `pub-hosted`, `maven-sdk-hosted`, `cocoapods-specs` |
| **CI/CD Runner** | Jenkins | Groovy pipelines (`ci/jenkins/`) | Automated security scans (Gate 1), Flutter/Android/Web builds (Test Build, Release Build, Web Build) |

---

## 3. MiniApp Integration Modes

The platform supports **4 active integration methods** (plus Flutter source/artifact variants):

1. **WebView (`WEB_URL`)** — Hosted web apps loaded inside the SuperApp's controlled WebView with origin allowlisting and the JS-to-Native `FSASuperApp` bridge.
2. **Flutter Package (`FLUTTER_PACKAGE`)** — Dart/Flutter packages hosted in Nexus `pub-hosted` (or Git), compiled directly into the SuperApp via `build-miniapps.json` and `mini_app_registry.generated.dart`.
3. **Native SDK (`NATIVE_SDK`)** — Compiled Android `.aar` (Nexus `maven-sdk-hosted`) and iOS `.xcframework` / CocoaPods (`cocoapods-specs`), wired into Gradle and `Podfile` via `native_sdks.json`.
4. **Deep Link (`DEEP_LINK`)** — External native apps launched via validated URI schemes / Universal Links.

---

## 4. Two-Gate Governance & CI/CD Model

- **CI Gate 1 (Automated Validation):** Triggered on submission (`SUBMITTED`). Runs static security scans, dependency/manifest checks, and the **Capability Gatekeeper** ("disable, don't fail" policy from [08-miniapp-sdk-contract.md](./08-miniapp-sdk-contract.md)).
- **Stage 1 (Test Build & QA):** Approved MiniApps enter `TESTING`. Jenkins `superapp-test-build` assembles `DRAFT`/`TESTING` + `pendingRevision` builds into `app-test` APKs (`apk-test-builds`).
- **CI Gate 2 (Production Release):** After `TEST_PASSED`, `superapp-release-build` compiles only `ACTIVE` (`LIVE`) MiniApps into signed release `.apk` / `.aab` (`apk-releases`) and `superapp-web` (`superapp-artifacts`).
