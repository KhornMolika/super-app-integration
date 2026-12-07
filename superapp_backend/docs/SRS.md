# Software Requirements Specification (SRS)
## FSA SuperApp Ecosystem & Governance Platform
### Non-Bank Financial Services Authority (FSA) — FinTech Center (FTC)
**Document Version:** 1.0.0  
**Project:** FinTech Center FSA SuperApp Platform (POC & Staging)  
**Standard Compliance:** IEEE Std 830-1998 / ISO/IEC/IEEE 29148  
**Last Updated:** December 3, 2026  
**Prepared By:** FinTech Center, General Secretariat, Non-Bank Financial Services Authority (FSA) Cambodia  
**Lead Architect / Author:** Khorn Molika  
**Stakeholder / Project Owner:** Chun Thavorac (Project Owner / Manager) & FinTech Center (FTC) Leadership  

---

## Table of Contents
1. [Introduction](#1-introduction)
   - 1.1 Purpose
   - 1.2 System Scope & Vision
   - 1.3 Definitions, Acronyms & Abbreviations
   - 1.4 Architectural Overview
   - 1.5 References & Out-of-Scope
2. [Overall Description](#2-overall-description)
   - 2.1 Product Perspective
   - 2.2 Supervised Entities (Tenants)
   - 2.3 Product Functions (Summary)
   - 2.4 Operating Environment & Tech Stack
3. [Stakeholders and User Classes](#3-stakeholders-and-user-classes)
   - 3.1 Internal & Partner Users
   - 3.2 Mobile Consumers & External Systems
   - 3.3 Out-of-Scope Users
4. [Functional Requirements (FR-001 to FR-140)](#4-functional-requirements)
   - [Module 1: MiniApp Registration & Multi-Tier Onboarding (FR-001 to FR-016)](#module-1-miniapp-registration--multi-tier-onboarding)
   - [Module 2: CI/CD Pipeline, Automated Security Scanners & Nexus Artifact Management (FR-017 to FR-032)](#module-2-cicd-pipeline-automated-security-scanners--nexus-artifact-management)
   - [Module 3: Governance, Review Request Checklist & Instant Zero-Binary Rollback (FR-033 to FR-048)](#module-3-governance-review-request-checklist--instant-zero-binary-rollback)
   - [Module 4: SuperApp Marketing Banners Full-Stack System (FR-049 to FR-062)](#module-4-superapp-marketing-banners-full-stack-system)
   - [Module 5: Device Capabilities & Mini-App SDK Bridge (FR-063 to FR-080)](#module-5-device-capabilities--mini-app-sdk-bridge)
   - [Module 6: Mobile SuperApp Consumer Shell & Dynamic Engine (FR-081 to FR-096)](#module-6-mobile-superapp-consumer-shell--dynamic-engine)
   - [Module 7: Notifications, Developer Announcements & System Alerts (FR-097 to FR-110)](#module-7-notifications-developer-announcements--system-alerts)
   - [Module 8: User Management, Multi-Tenancy & Platform Governance (FR-111 to FR-125)](#module-8-user-management-multi-tenancy--platform-governance)
   - [Module 9: SuperApp Ecosystem Architecture & Release Pipeline (FR-126 to FR-130)](#module-9-superapp-ecosystem-architecture--release-pipeline)
5. [Non-Functional Requirements (NFR-001 to NFR-025)](#5-non-functional-requirements)
   - 5.1 Security & Zero-Trust Isolation (NFR-001 to NFR-005)
   - 5.2 Performance, Throughput & Latency (NFR-006 to NFR-010)
   - 5.3 Reliability, Availability & Zero-Binary Rollback (NFR-011 to NFR-015)
   - 5.4 Usability, Responsiveness & Accessibility (NFR-016 to NFR-020)
   - 5.5 Testability, Quality Assurance & Auditability (NFR-021 to NFR-025)
6. [System Interfaces & Data Models](#6-system-interfaces--data-models)
7. [Requirements Traceability Matrix (RTM) Summary](#7-requirements-traceability-matrix-rtm-summary)
8. [Constraints & Assumptions](#8-constraints--assumptions)

---

## 1. Introduction

### 1.1 Purpose
This document establishes the official Software Requirements Specification (SRS) for the **FSA SuperApp Ecosystem & Governance Platform**. It defines the complete inventory of Functional Requirements (FR) and Non-Functional Requirements (NFR) governing:
1. The **FSA Backoffice Administration Portal** (Next.js 16 App Router).
2. The **FSA SuperApp Core Backend API Gateway** (NestJS 10 REST & WebSocket microservices).
3. The **FSA Mobile SuperApp Consumer Shell** (Flutter 3.44+ multi-engine mobile runtime).
4. The **Mini-App SDKs & Device Capability Bridges** (Flutter SDK, Web Bridge, Native SDK).
5. The **Automated CI/CD, Containerized Security Scanner & Nexus Pipeline** (Jenkins Fastlane & Sonatype Nexus).

### 1.2 System Scope & Vision
The FSA SuperApp Platform empowers Cambodia's Non-Bank Financial Services Authority (FSA) and authorized partner entities (commercial banks, microfinance institutions, insurers, public utilities, transit operators) to deploy, govern, verify, and run sandboxed mini-applications inside a unified consumer mobile super-app.

The platform provides regulatory assurance through:
- Automated containerized security audits.
- Cryptographic domain ownership challenges.
- Hardware-backed permission gating.
- Zero-binary client-side rollback mechanisms that instantly revoke unapproved capabilities without mobile store recompilation.

### 1.3 Definitions, Acronyms & Abbreviations
| Term / Acronym | Full Definition |
| :--- | :--- |
| **FSA** | Non-Bank Financial Services Authority of Cambodia. |
| **SDK Contract** | MiniApp SDK Runtime Contract ([08-miniapp-sdk-contract.md](./08-miniapp-sdk-contract.md)): Capability Generator Flow, `FSASuperApp` SDK Contract & Rejection Protocol. |
| **JSBridge** | Bi-directional JavaScript-to-Native communication channel in WebView runtimes. |
| **Zero-Binary Rollback** | Dynamic client capability revocation and app version reversion without submitting new APKs/IPAs to App Stores. |
| **Nexus OSS** | Sonatype Nexus Repository Manager hosting raw artifacts and private Flutter packages. |
| **Harbor** | Enterprise-grade private Docker/OCI container registry for deployed microservices. |
| **RBAC** | Role-Based Access Control enforced at API gateway and UI navigation levels. |
| **JWT** | JSON Web Token signed with RSA/HMAC containing scoped capability authorizations. |

### 1.4 Architectural Overview

| Layer | Component | Stack & Responsibilities |
| :---: | :--- | :--- |
| **1** | **Backoffice Portal** | Next.js 16 App Router, React 19, Tailwind CSS, Lucide Vector UI — Governance, Review, Releases, Banners & RBAC |
| **2** | **Backend API Gateway** | NestJS 10, TypeORM, PostgreSQL 16, Redis 7, MinIO S3, Resend Mail, Telegram Bot — Auth, State Machine & Proxies |
| **3** | **Mobile Shell & Runtimes** | Flutter 3.44, Riverpod 2.6, WebView JSBridge, Platform Channels — Consumer Shell & 4 MiniApp Runtimes |
| **4** | **CI/CD & Artifacts** | Jenkins Fastlane, Sonatype Nexus 3.98, Harbor OCI Registry — Gate 1 Security Scans & Gate 2 Build Assembly |
| **5** | **MiniApp Ecosystem** | Multi-runtime MiniApps across `WEBVIEW`, `FLUTTER_PACKAGE`, `NATIVE_SDK`, and `DEEP_LINK` |

### 1.5 References & Out-of-Scope

| # | Document / Artifact | Purpose |
| :---: | :--- | :--- |
| D1 | `BRD-FSA SuperApp BackOffice.md` | Business Requirements baseline |
| D2 | `docs/README.md`, `01-architecture.md` – `10-design-system.md` | Architecture, domain model, workflows, RBAC, UI, SDK contract & QA guides |
| D3 | `docs/05-api-reference.md` | Complete REST API inventory (261 route handlers across 32 controllers) |
| D4 | `docs/06-deployment.md` | Staging/production deployment, Harbor, Jenkins & environment setup |
| D5 | `docs/ERD.md` | Entity-Relationship Diagram for PostgreSQL / TypeORM |
| D6 | `super-app/packages/contract/capabilities.json` | Canonical host device capability contract (7 capabilities) |

**Out-of-Scope:**
- Internal business logic, core banking/insurance ledgers, and databases owned by partner MiniApps.
- External app store review timelines (Apple App Store / Google Play Store) and external telecom SMS/OTP carrier SLAs.
- Public-facing credential lookup portals (e.g., `Verify.gov.kh`), which are governed by separate FTC platforms.

---

## 2. Overall Description

### 2.1 Product Perspective
The **FSA SuperApp Ecosystem** sits as the central governance, CI/CD verification, and distribution hub between FSA's supervised entities/partner developers and the **FSA SuperApp Mobile Shell** used by staff and citizens. Every MiniApp must pass Backoffice registration, automated CI Gate 1 security scans, capability approval, and Stage 1/Stage 2 build assembly before reaching end users.

```text
Partner Developers / CI ──(PAT / Webhook)──┐
                                           ▼
FSA Staff Browser ──(JWT + RBAC)── SuperApp BackOffice & Backend API ──► Mobile SuperApp (Flutter)
                                           │
                                           ├──► Jenkins + Nexus 3 + GitLab (CI/CD & Artifacts)
                                           └──► Resend Email / Telegram Bot (Alerts)
```

### 2.2 Supervised Entities (Tenants)
The platform supports multi-tenant governance across FSA's General Secretariat, FinTech Center, supervised regulators, and authorized partner organizations:

| Code | Full Name | Classification |
| :--- | :--- | :--- |
| `FSA` | Non-Bank Financial Services Authority (General Secretariat) | Secretariat |
| `FTC` | FinTech Center | Unit |
| `IRC` | Insurance Regulator of Cambodia | Regulator |
| `SERC` | Securities and Exchange Regulator of Cambodia | Regulator |
| `SSRC` | Social Security Regulator of Cambodia | Regulator |
| `TRC` | Trust Regulator of Cambodia | Regulator |
| `AAR` | Accounting and Auditing Regulator | Regulator |
| `REBC` | Real Estate Business & Pawnshop Controller | Regulator |

### 2.3 Product Functions (Summary)
1. **MiniApp Onboarding & Lifecycle Governance** — Multi-step registration across 4 integration methods (`WEBVIEW`, `FLUTTER_PACKAGE`, `NATIVE_SDK`, `DEEP_LINK`), domain verification, and versioned release approvals (`DRAFT` → `ACTIVE`).
2. **Automated Security Scanning & CI/CD** — Gate 1 static/secret/SCA/DAST validation and Gate 2 Stage 1/Stage 2 mobile build assembly via Jenkins & Sonatype Nexus.
3. **Capability Catalog & SDK Bridge (SDK Contract)** — Device capability registry, proposal-driven codegen MRs, runtime JWT capability scoping, and graceful degradation.
4. **SuperApp Ecosystem, Releases & Banners** — Release comparison, rebuild controls, dynamic home marketing banners, and zero-binary emergency rollback/suspension.
5. **Users, Roles & Multi-Tenancy** — Organization hierarchy, custom RBAC permission matrices, developer Personal Access Tokens (PATs), and immutable audit logging.
6. **Notifications & Developer Alerts** — In-app notification center, announcements feed, Resend Email, and Telegram Bot alerts.

Primary BackOffice navigation routes include: `Dashboard` (`/`), `SuperApp & Releases` (`/releases`), `Banners` (`/banners`), `MiniApps` (`/miniapps`), `Issues` (`/issues`), `Capabilities` (`/capabilities`), `Guidelines` (`/guidelines`), `Preview` (`/preview`), `Notifications` (`/notifications`), `Users` (`/users`), `Roles` (`/roles`), `Organizations` (`/organizations`), `Audit Logs` (`/audit-logs`), and `Settings` (`/settings`).

### 2.4 Operating Environment & Tech Stack
- **Deployment:** Containerized services (Docker / Harbor OCI registry) behind HTTPS (TLS 1.2+).
- **Frontend Backoffice:** Next.js 16 (App Router), React 19, Tailwind CSS, Lucide Vector Icons, TypeScript 5.5.
- **Backend Services:** NestJS 10, TypeORM, PostgreSQL 16, Redis 7 (rate limiting & caching), MinIO S3 (`superapp-storage`).
- **Mobile Engine:** Flutter 3.44.4 (Dart 3.12.2), Riverpod 2.6, Dio, WebView Flutter, Local Auth, Flutter NFC Kit, Flutter Secure Storage.
- **CI/CD & Artifacts:** Jenkins 2.450 LTS (Fastlane), Sonatype Nexus 3.98.2 (`pub-hosted`, `npm-hosted`, `maven-sdk-hosted`, `cocoapods-specs`, `apk-*`), Self-Hosted GitLab.
- **Client Support:** Modern desktop/mobile browsers (Chrome, Edge, Firefox, Safari) for Backoffice; Android & iOS for SuperApp Mobile.

---

## 3. Stakeholders and User Classes

### 3.1 Internal & Partner Users

#### 3.1.1 Role Definitions
| Role ID | Role Name | Scope | Authority & Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **R-01** | `SUPER_ADMIN` | Global | Unrestricted platform-wide administrative authority across all organizations, users, system roles/RBAC, policies, and full MiniApp lifecycle (register, edit, approve, build, test, activate, suspend, archive). |
| **R-02** | `PLATFORM_ADMIN` | Global | Platform Operations. Manages organization onboarding, organization users, platform settings, capability registry operations, official Jenkins builds, platform testing verification, release activation, and operational suspensions. Does **not** hold default submission approval authority (separated from `APP_REVIEWER`). |
| **R-03** | `APP_REVIEWER` | Global | Ecosystem Reviewer & Security Auditor. Views all organizations' submissions on the Review & Diff Deck, inspects security reports/CVEs/SBOMs, reviews capability proposals, and issues **Approve**, **Reject**, or **Request Changes** verdicts. Does **not** edit submitted app configurations or trigger builds/activations. |
| **R-04** | `ORG_ADMIN` | Organization | Organization Administrator. Manages users, developers, collaborators, domain verification, and MiniApps within their own tenant organization (register, edit, submit, suspend own org apps, request archive). Cannot approve or activate at the platform level. |
| **R-05** | `MA_DEVELOPER` | Assigned MiniApps | MiniApp Developer. Registers (when authorized) and maintains assigned MiniApps, uploads artifacts/Git configs, runs developer-side checks & **Sandbox Preview**, resolves Gate 1 remediation checklists, and submits for review. Does **not** trigger official Jenkins host builds or mark platform testing passed. |
| **R-06** | `STAFF` | Organization | Internal FSA/regulatory employee accessing authorized internal MiniApps (e.g., HRMIS, attendance, staff services) and read-only catalog views. Distinct from `MA_DEVELOPER` and general public consumers. |

#### 3.1.2 Six-Role Permission Matrix (Target Governance Policy)
> *"Own org"* = user's assigned tenant organization; *"Assigned"* = owned or collaborator-assigned MiniApps (`VIEWER` / `DEVELOPER` / `MAINTAINER`); *"Limited"* = requires explicit permission or app assignment.

| Permission / Action | `SUPER_ADMIN` | `PLATFORM_ADMIN` | `APP_REVIEWER` | `ORG_ADMIN` | `MA_DEVELOPER` | `STAFF` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| View all organizations | Yes | Yes | Yes | No | No | No |
| View MiniApps | All | All | All | Own org | Assigned | Authorized |
| Register MiniApp | Any org | No* | No | Own org | If authorized | No |
| Edit MiniApp info & config | All *(audited)* | No* | No | Own org | Assigned | No |
| Submit for review | Yes | No | No | Own org | Assigned | No |
| Review / Approve / Reject / Request Changes | Yes | No | Yes | No | No | No |
| Review capability proposals | Yes | No | Yes | No | No | No |
| Sandbox preview & test APK download | Yes | Yes | Yes *(read)* | Own org | Assigned | No |
| Trigger official Jenkins build | Yes | Yes | No | No | No | No |
| Mark platform testing passed | Yes | Yes | No | No | No | No |
| Activate / Roll back MiniApp | Yes | Yes | No | No | No | No |
| Suspend MiniApp | All | All | Optional emergency | Own org | No | No |
| Archive MiniApp | Yes | Yes | No | Request | No | No |
| Manage organization users | All | Authorized scope | No | Own org | No | No |
| Manage MiniApp collaborators | All | Limited | No | Own org | Assigned | No |
| Manage platform RBAC & system roles | Yes | No | No | No | No | No |

#### 3.1.3 Three-Dimensional Authorization Model
Authorization decisions evaluate three independent dimensions together on every protected API and UI action:
1. **Organization Membership:** Binds tenant-scoped roles (`ORG_ADMIN`, `MA_DEVELOPER`, `STAFF`) to a single `organizationId` (e.g., `FSA`, `FTC`, `IRC`, `SERC`). Cross-organization collaboration is prohibited.
2. **Platform Role (RBAC):** Defines what *kind* of actions the user may perform (`miniapp:approve`, `miniapp:build`, `miniapp:activate`, `miniapp:update`, `user:manage`, etc.). The 6 core system roles are protected from deletion or governance-breaking edits.
3. **MiniApp-Level Access (`myAccess`):** Grants per-app scope (`VIEWER` -> `VIEW`, `DEVELOPER` -> `EDIT`, `MAINTAINER` -> `MAINTAIN`, `OWNER` -> `OWN`), ensuring global visibility or review permission never silently grants edit ownership.

#### 3.1.4 Separation of Duties & Governance
- **Governance vs. Operations Split:** `APP_REVIEWER` approves/rejects submissions and capability proposals; `PLATFORM_ADMIN` executes Jenkins builds, platform testing verification, and production activation.
- **Auditability & Self-Approval:** All privileged overrides, cross-org edits by `SUPER_ADMIN`, and lifecycle transitions are recorded in immutable audit logs. Production self-approval by the registering user requires independent review where feasible (or an audited exception for small teams).

### 3.2 Mobile Consumers & External Systems
- **Mobile Consumers (`END_USER`):** Citizens and FSA staff authenticating on the mobile SuperApp via phone/email/OTP to browse `/mobile/banners` and `/mobile/mini-apps`, launch MiniApps via SSO token exchange, and grant JIT device permissions. Distinct from Backoffice `STAFF` identities.
- **CI/CD & Registry Consumers:** Jenkins agents (`x-callback-token`) and developer CLIs (`typ: 'developer_pat'`) accessing `/api/pub` and `/api/sdk`.

### 3.3 Out-of-Scope Users
- External app store reviewers (Apple App Store / Google Play Store) and external telecom OTP/SMS carriers.
- Public verification portals (e.g., `Verify.gov.kh`), which are governed by separate FTC systems.

---

## 4. Functional Requirements

Requirements are written in the form **ID | Requirement | Priority (`MH`=Must-Have, `S`=Should, `C`=Could)**.
### Module 1: MiniApp Registration & Multi-Tier Onboarding

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-001 | **Four-Tier Integration Architecture:** The system shall support 4 distinct mini-app integration methods defined in `integration-config.ts`: `WEBVIEW`: Hosted web application running inside an isolated WebKit/Chromium container.; `FLUTTER_PACKAGE`: Dart package compiled/assembled into the native shell (supporting Artifact upload and Git Source modes).; `NATIVE_SDK`: Native Android (AAR/Maven) and iOS (Framework/CocoaPods) binaries.; `DEEP_LINK`: Registered custom URI scheme and external native application delegation. | MH |
| FR-002 | **Multi-Step Registration Wizard:** The Backoffice shall provide a 6-step guided wizard enforcing mandatory field validations, category selection, and state progression. | MH |
| FR-003 | **Multilingual Validation:** Mini-app titles and descriptions shall validate support for both English (Latin) and Khmer (Unicode) character sets. | MH |
| FR-004 | **Media & Logo Upload:** The system shall accept PNG/JPEG/SVG icon assets (max 2MB), enforce square 1:1 aspect ratios, and upload assets into private MinIO storage (`superapp-storage`). | MH |
| FR-005 | **DNS TXT Verification:** The system shall verify WebView domain ownership by querying DNS TXT records for a backend-generated challenge string (`fsa-verify=<TOKEN>`). | MH |
| FR-006 | **HTML Meta Tag Verification:** The system shall verify WebView domains by fetching the target root URL and probing for `<meta name="fsa-superapp-verification" content="<TOKEN>">`. | MH |
| FR-007 | **Well-Known Token Verification:** The system shall verify WebView domains by probing `https://<DOMAIN>/.well-known/fsa-superapp-token`. | MH |
| FR-008 | **Cryptographic Token Generator:** The system shall issue HMAC-SHA256 signed pre-verification tokens bound to specific organization and application IDs. | MH |
| FR-009 | **Target Audience Scoping:** The system shall allow administrators to assign audience scopes: `PUBLIC` (all consumers), `ALL_FSA_STAFF` (internal officers), or `ORGANIZATION_ONLY` (tenant employees). | MH |
| FR-010 | **Native SDK Class Locking:** The Backoffice shall lock Maven coordinates and Android entry class names (`com.company.module.EntryActivity`) to prevent runtime instantiation errors. | MH |
| FR-011 | **Git Commit SHA Resolution:** The system shall connect to partner Git repositories via SSH deploy keys and automatically resolve the latest HEAD commit SHA on branch/tag change. | MH |
| FR-012 | **Deep Link Syntax Validation:** The system shall validate custom URI schemes against RFC 3986 syntax and prohibit reserved schemes (`http`, `https`, `file`, `javascript`). | MH |
| FR-013 | **Store Fallback Redirection:** For Deep Link mini-apps, the system shall require Apple App Store and Google Play URLs to redirect users when the target app is not installed. | MH |
| FR-014 | **Capability Proposal Engine:** Mini-app registrants shall select required hardware capabilities from a defined registry and supply detailed business justifications for each. | MH |
| FR-015 | **Interactive Web Sandbox Preview:** The Backoffice shall provide an embedded web preview runner (`/superapp-sandbox`) compiling Flutter Web containers with a simulated JSBridge inspector. | S |
| FR-016 | **Nexus APK Download Proxy:** The Backoffice route `/api/download-apk` shall stream APK binaries from Nexus storage, stripping restrictive iframe sandbox CSP download headers. | MH |

### Module 2: CI/CD Pipeline, Automated Security Scanners & Nexus Artifact Management

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-017 | **Two-Stage Build Assembly:** The Jenkins pipeline shall enforce two discrete packaging phases: *Stage 1 (Debug Build)*: Generated upon initial submission for automated scanning and reviewer inspection.; *Stage 2 (Release Build)*: Production signed APK assembled upon Super Admin final approval. | MH |
| FR-018 | **Dynamic Apps Fast-Track Pipeline:** The pipeline shall bypass binary Jenkins compilation for `WEBVIEW` and `DEEP_LINK` mini-apps, instantly promoting them from `APPROVED` to `TESTING`. | MH |
| FR-019 | **Fastlane Android Assembly:** Jenkins shall execute Fastlane tasks compiling both universal APKs and split architecture (`arm64-v8a`) binaries. | MH |
| FR-020 | **Containerized Security Audit:** Build jobs shall trigger isolated containerized security scanners probing mini-app bundles before reviewer handoff. | MH |
| FR-021 | **Secret Leakage Detection:** Scanners shall analyze source code and strings for exposed API keys, private keys, AWS tokens, and hardcoded credentials. | MH |
| FR-022 | **Vulnerability & Injection Probes:** Scanners shall verify input validation boundaries to detect SQL injection, command execution, and insecure HTTP network endpoints. | MH |
| FR-023 | **Sonatype Nexus Repository Hosting:** Compiled test and release artifacts shall upload automatically to Sonatype Nexus raw repositories (`apk-test-builds`). | MH |
| FR-024 | **SHA-256 Release Checksums:** Every compiled artifact must generate and record an immutable SHA-256 checksum in the release manifest. | MH |
| FR-025 | **Port 443 SSH Firewall Bypass:** Jenkins agent nodes shall route Git SCM requests over SSH port 443 (`ssh.github.com` / private GitLab) to bypass corporate egress firewall locks. | MH |
| FR-026 | **Webhook Callback Receiver:** The API Gateway endpoint `POST /integrations/jenkins/build-callback` shall authenticate Jenkins webhook tokens and advance mini-app states. | MH |
| FR-027 | **Intelligent Failure Classifier:** The build engine shall analyze console logs to distinguish between *Platform Infrastructure Defects* (network timeouts, disk exhaustion) and *Developer Code Defects* (compilation errors, lint failures). | S |
| FR-028 | **Nexus Storage Retention Policy UI:** The Backoffice `/settings/retention` route shall provide controls to configure artifact expiration windows (days) and maximum retained versions per app. | S |
| FR-029 | **Real-Time Telegram Build Cards:** The build engine shall dispatch Telegram bot notification cards displaying build status, commit SHA, and direct download links. | MH |
| FR-030 | **Transactional Resend Emails:** Developers shall receive transactional emails via Resend notifying them of scan completions, approvals, or review change requests. | MH |
| FR-031 | **Harbor Container Deployment Script:** The platform shall provide automated PowerShell scripts (`publish-containers-to-harbor.ps1 -Target all`) building and publishing OCI containers to Harbor registry. | S |
| FR-032 | **Diagnostic Log Streaming:** Authorized reviewers shall view live and historical Jenkins build logs directly within the Backoffice mini-app detail drawer. | S |

### Module 3: Governance, Review Request Checklist & Instant Zero-Binary Rollback

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-033 | **Finite State Machine:** Mini-apps shall transition deterministically across `MiniAppLifecycleStatus` (`DRAFT` ➔ `SUBMITTED` ➔ `IN_REVIEW` ➔ `APPROVED` ➔ `APPROVED_FOR_TESTING`, with `BUILDING` and branching `CHANGES_REQUESTED`, `REJECTED`, and `SUSPENDED` states) paired with availability stages (`TESTING`, `PRODUCTION`, `SUSPENDED`). | MH |
| FR-034 | **Structured Change Request Modal:** Reviewers shall return applications with structured change requests selecting from 6 standardized tags: Security, Compliance, UI/UX, Performance, Metadata, or Capabilities. | MH |
| FR-035 | **Remediation Quick-Fix Snippets:** The review modal shall provide pre-written regulatory guidance snippets that populate directly into developer feedback. | S |
| FR-036 | **Gated Developer Resubmission:** In the partner portal, the "Resubmit for Review" action shall remain cryptographically and visually disabled until all checklist items are checked off. | MH |
| FR-037 | **Multi-Version Revision Tracking:** The database shall maintain an immutable revision ledger tracking each version bump (`v1.0.0` ➔ `v1.1.0`), recording granted permissions, code URLs, and release notes. | MH |
| FR-038 | **Backoffice Version History Tab:** The Backoffice shall feature a dedicated `VersionHistoryTab` displaying all past and active versions, author timestamps, and active status indicators. | S |
| FR-039 | **Instant One-Click Rollback Endpoint:** Super Admins shall execute emergency rollbacks via `POST /miniapps/:id/rollback`, designating the target prior version. | MH |
| FR-040 | **Zero-Binary Client Revocation:** Rolling back an app shall instantly update the mobile catalog manifest, causing mobile clients to revoke unapproved hardware permissions immediately without native recompilation. | MH |
| FR-041 | **Version Diff Inspection:** Reviewers shall inspect side-by-side capability and configuration differences between the active version and previous versions. | S |
| FR-042 | **Audit Ledger Logging:** Every state transition, change request, capability grant, and rollback must write an append-only audit record containing user ID, IP address, and payload diff. | MH |
| FR-043 | **MiniApp Suspension Controls:** `SUPER_ADMIN` and `PLATFORM_ADMIN` shall suspend any active mini-app globally, and `ORG_ADMIN` shall suspend mini-apps belonging to their own organization, dropping them from consumer mobile feeds in real time. | MH |
| FR-044 | **Tenant Ownership Transfer:** The system shall allow `SUPER_ADMIN` to transfer mini-app ownership across organizations while recalculating access privileges. | MH |
| FR-045 | **Cross-Organization Registration Gate:** `SUPER_ADMIN` can register mini-apps on behalf of any approved organization, whereas `ORG_ADMIN` and authorized `MA_DEVELOPER` users are locked to their own tenant organization. | MH |
| FR-046 | **Reviewer Feedback Timeline:** The mini-app review drawer shall display a chronological history of all review rounds, comments, and reviewer identities. | S |
| FR-047 | **Automated E2E Lifecycle Regression Suite:** The platform shall maintain automated Jest suites (`e2e-capability-version-lifecycle.spec.ts`) verifying version bumps, reviewer approvals, and rollback revocation. | S |
| FR-048 | **Sandbox Warm-Up on Scan Pass:** The moment an app passes automated security scanning, the platform shall pre-compile its interactive web sandbox preview before reviewer inspection begins. | S |

### Module 4: SuperApp Marketing Banners Full-Stack System

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-049 | **Dedicated Backoffice Banners Route:** The Backoffice shall provide a dedicated administrative route `/banners` for marketing and promotional carousel management. | MH |
| FR-050 | **Banner Asset Ingestion:** The banner modal shall accept 16:9 aspect ratio image assets (PNG, JPG, WebP up to 5MB) and upload them to private storage. | MH |
| FR-051 | **Drag-and-Drop Sequencing:** The Backoffice table shall support drag-and-drop reordering to adjust banner presentation priority on mobile devices. | MH |
| FR-052 | **Batch Reordering Endpoint:** The API Gateway endpoint `PATCH /banners/reorder` shall accept an array of `{ id, displayOrder }` pairs and persist ordering within an atomic database transaction. | MH |
| FR-053 | **Action Target Selector:** Each banner must be mapped to one of three target actions: `MINIAPP`: Deep launches an approved mini-app within the mobile shell container.; `DEEPLINK`: Triggers an external or registered custom scheme deep link.; `EXTERNAL_URL`: Launches an external web page in a secure in-app browser sheet. | MH |
| FR-054 | **Temporal Scheduling Controls:** Banners shall support optional start date (`startDate`) and expiration date (`endDate`) controls, alongside an instant `isActive` toggle. | MH |
| FR-055 | **Mobile Screen Simulator:** The banner modal shall display a live mobile viewport preview rendering the banner exactly as it will appear in the consumer shell. | S |
| FR-056 | **Admin Banner Querying:** The endpoint `GET /banners` shall allow administrators to query banners with pagination, search, active state, and audience filters. | MH |
| FR-057 | **Banner Creation API:** The endpoint `POST /banners` shall accept multipart/form-data or JSON payloads to register banners with audience scoping. | MH |
| FR-058 | **Banner Modification API:** The endpoints `PUT /banners/:id` and `PATCH /banners/:id` shall update banner metadata, re-upload assets, or adjust scheduling dates. | MH |
| FR-059 | **Banner Deletion API:** The endpoint `DELETE /banners/:id` shall remove the banner record and delete associated media objects from private storage. | MH |
| FR-060 | **Public Filtered Mobile Feed:** The endpoint `GET /mobile/banners` shall return only active, currently unexpired banners matching the caller's audience privileges (`PUBLIC` or `ALL_FSA_STAFF`). | MH |
| FR-061 | **Flutter Home Carousel Slider:** The Flutter SuperApp Home screen shall consume `bannersProvider` to render an animated auto-playing carousel slider (`HeroBannerSlider`). | MH |
| FR-062 | **Offline Banner Fallback:** When the mobile device is offline, the banner carousel shall render cached local fallback assets rather than displaying empty states. | S |

### Module 5: Device Capabilities & Mini-App SDK Bridge

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-063 | **Standard Hardware Rejection Envelope:** All device capability bridges must conform to SDK Contract specification, returning standardized rejection objects: (`{ "success": false, "error": { "code", "message", "userActionRequired" } }`) | MH |
| FR-064 | **Cryptographic Capability Token:** Device hardware access shall require a backend-signed JWT launch token containing authorized capability scopes in its payload. | MH |
| FR-065 | **Runtime Permission Gate:** The mobile shell shall reject capability invocations if the calling mini-app's launch token lacks the required scope. | MH |
| FR-066 | **Hardware Availability Probe:** Mini-apps shall invoke `canIUse(capabilityKey)` to verify whether the host device supports a feature before invoking it. | MH |
| FR-067 | **Geolocation Bridge:** The `get_location` bridge shall query high-accuracy GPS coordinates, returning latitude, longitude, altitude, accuracy (meters), and ISO-8601 timestamp. | MH |
| FR-068 | **Biometric Authentication Bridge:** The `biometric_auth` bridge shall invoke device biometric prompts (Fingerprint, TouchID, FaceID, Device PIN), returning boolean success upon verification. | MH |
| FR-069 | **QR & Barcode Scanner Bridge:** The `scan_qr_code` bridge shall launch an integrated camera viewfinder, decode barcodes/QR codes, and return raw text payloads. | MH |
| FR-070 | **Camera Photo Capture Bridge:** The `take_photo` bridge shall capture photos from device cameras with configurable compression and aspect ratio constraints. | MH |
| FR-071 | **Photo Gallery Picker Bridge:** The `photo_library` bridge shall invoke system image pickers allowing users to select existing device photos. | MH |
| FR-072 | **Hardware Encrypted Secure Storage:** The `secure_storage` bridge shall provide sandboxed key-value storage backed by Android Keystore and iOS Keychain (`get`, `set`, `delete`). | MH |
| FR-073 | **NFC Contactless Card Reader:** The `nfc` bridge shall read NFC tags, contactless transit cards, and RFID badges, returning serial numbers and NDEF payloads. | MH |
| FR-074 | **Flutter SDK Distribution:** The platform shall publish `fsa_superapp_miniapp_flutter_sdk` (Contract v2.0.0) exposing typed wrappers for all 7 capabilities. | MH |
| FR-075 | **Banking Mini-App Playground:** The `ma_webview_banking` sample app shall test all 7 capabilities in Next.js 16, simulating fund transfers and SDK Contract error envelopes. | C |
| FR-076 | **KYC Identity Mini-App SDK:** The `ma_flutter_kyc` sample app shall consume the Flutter SDK to capture National ID photos, verify face biometrics, and geocode addresses. | C |
| FR-077 | **Insurance Claim Mini-App Bridge:** The `ma_webview_insurance` sample app shall capture vehicle damage photos, roadside GPS assistance, and biometric quote sign-offs. | C |
| FR-078 | **HR Attendance Geofence Mini-App:** The `fsa_hr_miniapp` sample app shall enforce GPS geofencing (< 1,000m from FSA HQ: `11.5564, 104.9282`), biometric punch verification, and encrypted storage punch receipts. | C |
| FR-079 | **Transit NFC Tap-to-Ride Mini-App:** The `ma_flutter_transit` sample app shall exercise `readNfc` turnstile tap-to-ride, QR gate scanning, and GPS nearest transit stop lookups. | C |
| FR-080 | **Retail Loyalty Rewards Mini-App:** The `ma_flutter_loyalty` sample app shall exercise `scan_qr_code` for merchant rewards points and `secure_storage` for encrypted offline voucher vaults. | C |

### Module 6: Mobile SuperApp Consumer Shell & Dynamic Engine

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-081 | **Dynamic Catalog Feed:** The endpoint `GET /mobile/catalog` shall deliver approved mini-apps grouped by category, filtered by user audience scopes. | MH |
| FR-082 | **Single Sign-On Launch Token:** The endpoint `GET /mobile/launch-token` shall issue cryptographic launch tokens enabling seamless mini-app entry without re-authentication. | MH |
| FR-083 | **Mobile Consumer Authentication:** The mobile shell shall support phone number and password authentication with OTP verification (`POST /mobile/auth/login`). | MH |
| FR-084 | **Consumer Registration:** The mobile shell shall allow new consumers to register with phone number, password, and SMS/Email verification (`POST /mobile/auth/register`). | MH |
| FR-085 | **Dynamic Mobile Configuration:** The endpoint `GET /mobile/config` shall provide minimum supported app versions, maintenance banners, and forced update flags. | MH |
| FR-086 | **Regulator Directory Feed:** The endpoint `GET /mobile/regulators` shall return official directory information for the Non-Bank Financial Services Authority. | MH |
| FR-087 | **Bidirectional WebView JSBridge:** The Flutter mobile shell shall embed WebView containers with a secure bidirectional JavaScript bridge routing messages to native platform channels. | MH |
| FR-088 | **Native SDK Platform Channels:** The mobile shell shall maintain MethodChannels invoking pre-compiled native Android/iOS SDK modules. | MH |
| FR-089 | **Deep Link Scheme Interception:** The shell shall intercept registered URL schemes, routing internal traffic to mini-app engines and external links to system browsers. | MH |
| FR-090 | **Dynamic Wi-Fi Host Resolution:** In development mode, the mobile app shall dynamically resolve host workstation IP addresses across local subnets. | S |
| FR-091 | **Consumer Avatar Management:** Consumers shall upload profile avatars via `POST /mobile/me/avatar`, served securely via `GET /mobile/me/avatar` with ETag caching. | MH |
| FR-092 | **Consumer Account Deletion:** The mobile shell shall provide a self-service account deletion workflow adhering to App Store / Google Play privacy guidelines (`POST /mobile/me/delete`). | MH |
| FR-093 | **Global Connectivity Guard:** The mobile shell shall monitor real-time network connectivity, displaying non-intrusive offline banners when connectivity is lost. | MH |
| FR-094 | **Wallet Interface:** The mobile shell shall provide a digital wallet dashboard displaying simulated cash balances, loyalty points, and transaction history. | S |
| FR-095 | **Material 3 Theme Engine:** The mobile UI shall adhere to Material Design 3 guidelines with seed color schemes (`#059669` emerald, `#0891B2` cyan). | S |
| FR-096 | **Zero-Binary Cache Invalidation:** When a mini-app is updated or rolled back, the mobile catalog cache shall invalidate instantly upon next app foregrounding. | MH |

### Module 7: Notifications, Developer Announcements & System Alerts

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-097 | **Notification Listing:** The endpoint `GET /notifications` shall deliver paginated notifications for authenticated staff, including read states and timestamps. | MH |
| FR-098 | **Single Notification Read Receipt:** The endpoint `PATCH /notifications/:id/read` shall mark individual notification items as read. | MH |
| FR-099 | **Single Notification Deletion:** The endpoint `DELETE /notifications/:id` shall delete a specific notification item. | MH |
| FR-100 | **Multi-Notification Selection UI:** The Backoffice notification center shall provide checkboxes to select individual notifications or "Select All". | MH |
| FR-101 | **Bulk Notification Deletion API:** The endpoint `DELETE /notifications/bulk` shall accept an array of notification IDs and purge them within a single transaction. | MH |
| FR-102 | **Developer Direct Alert Modal:** The Backoffice shall provide a `SendAlertModal` allowing administrators to compose and dispatch technical notices directly to mini-app dev teams. | MH |
| FR-103 | **Developer Alert Dispatch API:** The endpoint `POST /miniapps/:id/notify-developer` shall validate administrative permissions and dispatch issue notices to registered team members. | MH |
| FR-104 | **Developer Announcements Feed:** The endpoint `GET /announcements` shall deliver platform-wide announcements for developer dashboards with audience filtering. | S |
| FR-105 | **Developer Announcements Unread Counter:** The endpoint `GET /announcements/unread` shall return the count of unread announcements for the logged-in developer. | S |
| FR-106 | **Real-Time WebSocket Notifications:** The backend shall maintain WebSocket gateways dispatching real-time notifications to the Backoffice bell indicator. | MH |
| FR-107 | **Notification Category Taxonomy:** Notifications shall categorize into the 5 BRD-aligned categories: `System Updates`, `Security`, `MiniApp Updates`, `Announcements`, and `Action Required`. | MH |
| FR-108 | **Notification Deep Linking:** Clicking a notification in the Backoffice shall navigate directly to the affected mini-app review drawer or detail view. | S |
| FR-109 | **System Event Logging:** Critical administrative actions (approvals, rollbacks, deletions) shall automatically dispatch audit notifications to platform administrators. | MH |
| FR-110 | **Automated Notification Pruning:** The backend shall run scheduled background tasks pruning read notifications older than 90 days. | S |

### Module 8: User Management, Multi-Tenancy & Platform Governance

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-111 | **Multi-Tenancy Isolation:** The database shall enforce tenant isolation, ensuring partner organizations cannot access or modify each other's mini-apps. | MH |
| FR-112 | **Organization Profile CRUD:** Administrators shall create, view, edit, and deactivate organizations, storing business registration numbers and legal classifications. | MH |
| FR-113 | **Official Contact Email Binding:** Each organization must specify an official contact email utilized for regulatory notifications and domain verification. | MH |
| FR-114 | **Cascading Inactivation Warnings:** Deactivating or deleting an organization shall trigger a modal displaying the count of associated mini-apps and users that will be affected. | MH |
| FR-115 | **Role-Based & Scoped Access Control:** The backend shall enforce `@RequirePermissions()` decorators (`JwtAuthGuard` + `RbacGuard`) together with organization scoping and per-app `MiniAppAccess` checks across all endpoints, keeping approval permissions separate from build/test/activation permissions. | MH |
| FR-116 | **Role & Permission Management UI:** The Backoffice `/roles` route shall allow `SUPER_ADMIN` to define custom permission matrices for staff and partner roles while protecting the 6 core system roles from deletion. | MH |
| FR-117 | **Assigned Users Counter:** The roles table shall display real-time counters of users assigned to each role alongside active/inactive status toggles. | MH |
| FR-118 | **User Approval State Machine:** New user registrations shall enter a `PENDING_APPROVAL` state, requiring administrative verification before access is granted. | MH |
| FR-119 | **Single-Use Password Reset Tokens:** Password reset requests shall generate cryptographic single-use 6-digit OTP codes expiring within 15 minutes. | MH |
| FR-120 | **Auth Rate Limiting Guard:** The auth controller shall enforce rate limits (`AuthRateLimitGuard`) restricting consecutive failed login attempts by IP and email. | MH |
| FR-121 | **Nexus Artifact Retention Controls:** The Backoffice shall provide visual controls to configure automatic artifact pruning policies based on age and build counts. | S |
| FR-122 | **Jenkins Timing Configuration:** The Backoffice shall allow Super Admins to configure pipeline execution timeouts and polling frequencies (`/settings/pipeline-timing`). | S |
| FR-123 | **Platform Integration Methods Policy:** The endpoint `PUT /settings/integration-methods` shall enable/disable specific integration tiers platform-wide. | MH |
| FR-124 | **Tenant Integration Tier Overrides:** The endpoint `PUT /organizations/:id/methods` shall define organization-specific integration tier policies (e.g., forbidding Native SDK for unvetted partners). | MH |
| FR-125 | **Security Validation & CVE Ledger:** The Backoffice `/security` tab shall maintain a ledger of completed security scans, identified CVEs, and compliance remediation logs. | MH |
| FR-131 | **Unsaved Changes Cancel Confirmation:** The Backoffice shall prompt for confirmation before discarding modified/unsaved form data when cancelling MiniApp Registration or Role Create/Edit workflows. | C |
| FR-132 | **Role Listing Filter by Group Permission:** The Backoffice `/roles` listing shall support filtering roles by Group Permission (module/permission group) in addition to text Search. | S |
| FR-133 | **Developer PAT Isolation, Rotation & Expiry Reminders:** Developer Personal Access Tokens shall be signed with `typ: 'developer_pat'` (blocked by `JwtAuthGuard` on Backoffice admin routes), enforce immediate `isActive`/`expiresAt` revocation on `/api/pub` and `/api/sdk`, record `lastUsedAt`, support one-click rotation (`POST /api/auth/access-tokens/:id/rotate`), and send 7-day expiry reminders via Email and Telegram. | MH |

### Module 9: SuperApp Ecosystem Architecture & Release Pipeline

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| FR-126 | **SuperApp Ecosystem & Release Navigation:** The Backoffice shall provide a dedicated top-level `SuperApp & Releases` route (`/releases`, with automatic `/superapp` redirection) in `SidebarNav.tsx` under the `ECOSYSTEM` navigation group, protected by `super_app:read` permissions. | MH |
| FR-127 | **Ecosystem Health & Version Tracking:** The endpoints `GET /super-app/ecosystem-status` and `GET /super-app/info` shall expose real-time metrics including live production version (`v0.0.1`), next candidate assembly (`v0.0.3`), total bundled mini-apps, and infrastructure health. | MH |
| FR-128 | **Security Gate 2 Checksum Verification & Assembly:** The `ReleaseAssemblyVerificationController` (`/release-assembly`) and `POST /release-assembly/build-callback` shall execute Security Gate 2 verification, validating SHA-256 checksums and build stages for bundled mini-apps when assembling official SuperApp builds. | MH |
| FR-129 | **SuperApp Release Comparison - SA vs SA:** The endpoint `GET /super-app/releases/compare?base=v1&target=v2` and `SuperAppReleaseCompareModal` shall calculate side-by-side release diffs, highlighting bundled mini-app additions/removals, version upgrades, and capability changes. | S |
| FR-130 | **SuperApp Flutter Shell Rebuild Panel:** The Backoffice shall provide `SuperAppRebuildPanel` with Super Admin RBAC (`super_app:manage`), enabling authorized administrators to trigger Flutter shell recompilation and binary packaging directly from the Backoffice with real-time log streaming. | S |
| FR-134 | **MiniApp Enable/Disable & Release Compliance Tracking:** The SuperApp module shall allow `SUPER_ADMIN` and `PLATFORM_ADMIN` to enable/disable MiniApps and track MiniApp acknowledgment, action-status, and MiniApp counts on the current vs. previous SuperApp release version. | MH |
| FR-135 | **WebView Navigation & Redirect Origin Lock:** The Flutter mobile shell shall enforce domain-verified origin allowlists on WebView `navigationDelegate` so MiniApps cannot redirect users to unverified external domains inside the SuperApp shell. | MH |
| FR-136 | **Strict OS Manifest Permission Gate:** CI Gate 1 shall parse `AndroidManifest.xml` and `Info.plist` for `NATIVE_SDK` and `FLUTTER_PACKAGE` submissions and reject builds requesting OS permissions not declared and approved in Backoffice. | MH |
| FR-137 | **SuperApp & MiniApp Dashboards:** The Backoffice `/` dashboard shall provide a **SuperApp Dashboard** (total MiniApps, pending reviews, supported permissions, test vs. production build versions, infrastructure status) and a **MiniApp Dashboard** (health status, current vs. latest version, pending tasks, unread announcements, and recent activity). | MH |
| FR-138 | **Role Clone & Assignment Delete Protection:** The Backoffice `/roles` module shall support cloning an existing role (`/roles/create?cloneFrom=<id>`) and shall prevent deleting any role currently assigned to one or more users. | S |
| FR-139 | **User CRUD, Listing & Multi-Field Filtering:** The Backoffice `/users` module shall allow `SUPER_ADMIN` (global), `PLATFORM_ADMIN` (authorized operational scope), and `ORG_ADMIN` (own organization) to create, view, edit, and delete user accounts with unique Full Name and Email, Role and Organization assignment, Active/Inactive status, optional Telegram Alert Channel, and filtering by Username, Email, Role, and Status. | MH |
| FR-140 | **MiniApp Listing Search, Filters & Preview:** The Backoffice `/miniapps` listing shall display MiniApp Name, MiniApp ID, Organization, Integration Type, Status, Version, and Launch-box Preview, with search by MiniApp Name/ID and filters by Integration Type and Status. | S |

## 5. Non-Functional Requirements

### 5.1 Security & Zero-Trust Isolation

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| NFR-001 | **Principle of Least Privilege:** Mini-apps running in the mobile shell or web sandbox shall have zero implicit access to device hardware APIs without explicit Backoffice capability grants. | MH |
| NFR-002 | **Cryptographic Token Signing:** Capability launch tokens must be cryptographically signed using RSA-256 or HMAC-SHA256 with ephemeral or rotating keys. | MH |
| NFR-003 | **Iframe Sandbox Hardening:** Web sandbox previews must run in sandboxed iframes restricting script execution, top-navigation, and popups (`sandbox="allow-scripts allow-same-origin"`). | MH |
| NFR-004 | **Artifact Tamper Proofing:** All binaries stored in Nexus and distributed to mobile clients must match their recorded SHA-256 cryptographic hashes. | MH |
| NFR-005 | **Input Sanitization:** All form submissions and REST endpoints must sanitize inputs against shared Zod/class-validator schemas, rejecting malformed requests with structured 400 Bad Request responses. | MH |

### 5.2 Performance, Throughput & Latency

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| NFR-006 | **Backoffice Page Latency:** Backoffice pages shall render within 500ms on standard 4G broadband connections. | MH |
| NFR-007 | **Search Debounce Efficiency:** Client-side search and filtering inputs must be debounced by 300ms before dispatching remote network queries. | MH |
| NFR-008 | **Streaming Binary Proxying:** The APK streaming proxy (`/api/download-apk`) shall stream binaries directly from storage with chunked transfer encoding, avoiding memory exhaustion. | MH |
| NFR-009 | **Mobile Shell Startup:** The Flutter mobile shell shall complete cold startup and render the catalog home screen within 1.5 seconds on mid-range Android devices. | MH |
| NFR-010 | **Sub-50ms Token Verification:** Capability JWT verification at the mobile bridge platform channel must execute within 50 milliseconds. | MH |

### 5.3 Reliability, Availability & Zero-Binary Rollback

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| NFR-011 | **Sub-Second Rollback Propagation:** Initiating a version rollback from the Backoffice must propagate to the mobile catalog within 1 second without server downtime. | MH |
| NFR-012 | **High Availability SLA:** Core backend services and API gateways shall maintain 99.9% uptime outside of scheduled maintenance windows. | MH |
| NFR-013 | **Atomic Transaction Safety:** All multi-entity state updates (reordering banners, rolling back versions, deleting organizations) must execute within PostgreSQL ACID transactions. | MH |
| NFR-014 | **Offline-First Mobile Shell:** When connectivity is lost, the Flutter mobile app must continue functioning in read-only mode using cached catalog and voucher data. | MH |
| NFR-015 | **Resilient WebSocket Reconnection:** Backoffice and mobile notification sockets must implement exponential backoff reconnection strategies upon network interruption. | MH |

### 5.4 Usability, Responsiveness & Accessibility

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| NFR-016 | **Responsive Mobile Backoffice:** Backoffice layouts must adapt seamlessly to mobile viewports (< 640px), stacking table records into readable mobile cards. | S |
| NFR-017 | **Standardized Vector Iconography:** The Backoffice and mobile applications must exclusively utilize Lucide/Material vector icons (zero emojis). | S |
| NFR-018 | **WCAG 2.1 AA Contrast Compliance:** All user interface components and text labels must meet WCAG 2.1 Level AA color contrast standards (minimum 4.5:1 ratio). | S |
| NFR-019 | **Form Hydration & Draft Persistence:** Unsubmitted multi-step wizard progress must save locally to prevent data loss upon accidental browser refresh. | S |
| NFR-020 | **Clear Error Messaging:** Error dialogs must state actionable next steps (e.g., explaining why a domain verification challenge failed with remediation instructions). | S |

### 5.5 Testability, Quality Assurance & Auditability

| ID | Requirement | Priority |
| :--- | :--- | :---: |
| NFR-021 | **Automated Test Coverage:** The backend and mobile codebases shall maintain automated unit, integration, and E2E test suites across all core modules (`*.spec.ts` in `superapp_backend/src` and `flutter test` in `super-app`). | MH |
| NFR-022 | **Zero Dart Analyzer Issues:** All Flutter mobile packages and mini-apps must compile with zero Dart analyzer errors or lint warnings. | MH |
| NFR-023 | **Immutable Audit Trails:** Audit logs must record timestamp, user ID, client IP, action type, and before/after payloads for all administrative operations. | MH |
| NFR-024 | **E2E Regression Traceability:** Every critical user journey (app registration, approval, capability grant, rollback) must have automated E2E test coverage. | MH |
| NFR-025 | **Automated Knowledge Graph Maintenance:** Codebase ASTs, dependencies, and community clusters must remain indexed and queryable via `graphify` knowledge graphs. | S |

## 6. System Interfaces & Data Models

### 6.1 Database Entities (TypeORM / PostgreSQL)
1. `MiniApp`: Stores application metadata, current status, owner organization, and integration tier.
2. `MiniAppVersion`: Stores version numbers, build numbers, release notes, commit SHAs, and capability snapshots.
3. `Banner`: Stores marketing banner assets, display orders, audience scopes, and scheduling dates.
4. `Organization`: Stores tenant profiles, legal classifications, and integration tier policy overrides.
5. `User`: Stores administrative and partner user accounts, hashed credentials, and role bindings.
6. `Notification`: Stores user alerts, read receipts, category tags, and payload references.
7. `Announcement`: Stores developer broadcast updates and unread receipts.
8. `AuditLog`: Stores immutable administrative event logs and state transition history.

### 6.2 External System Interfaces
- **Sonatype Nexus 3.98**: REST API integration for uploading and querying compiled APKs and private Dart packages.
- **Jenkins 2.450 LTS**: Webhook integration for triggering Fastlane builds and receiving compilation callbacks.
- **Harbor Registry**: OCI container registry for microservice deployments.
- **Resend Email API**: Transactional SMTP/HTTP API for DKIM/SPF verified developer notification emails.
- **Telegram Bot API**: Webhook for broadcasting real-time security alerts and build completion cards.

---

## 7. Requirements Traceability Matrix (RTM) Summary

| Module ID | Module Name | FR Range | Total FRs | Implementation Files | Automated Test Suites |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **M-01** | MiniApp Registration & Onboarding | FR-001 – FR-016, FR-140 | 17 | `miniapps/`, `webview-verification/` | `miniapps.service.spec.ts` |
| **M-02** | CI/CD & Security Scanning | FR-017 – FR-032 | 16 | `integrations/jenkins/`, `settings/` | `jenkins.service.spec.ts` |
| **M-03** | Governance & Zero-Binary Rollback | FR-033 – FR-048 | 16 | `miniapps/status/`, `version/` | `e2e-capability-version-lifecycle.spec.ts` |
| **M-04** | SuperApp Banners Full-Stack | FR-049 – FR-062 | 14 | `banners/`, `mobile/banners` | `banners.service.spec.ts` |
| **M-05** | Device Capabilities (SDK Contract) | FR-063 – FR-080 | 18 | `packages/fsa-superapp-miniapp-*-sdk` | `loyalty_test.dart`, `transit_test.dart` |
| **M-06** | Mobile Consumer Shell | FR-081 – FR-096 | 16 | `super-app/lib/features/` | `mobile.http.spec.ts`, `mobile-catalog.service.spec.ts` |
| **M-07** | Notifications & Announcements | FR-097 – FR-110 | 14 | `notifications/`, `announcements/` | `notifications.service.spec.ts` |
| **M-08** | Organizations & Governance | FR-111 – FR-125, FR-131 – FR-133, FR-138 – FR-139 | 20 | `organizations/`, `access-control/` | `organizations.service.spec.ts`, `rbac.guard.spec.ts` |
| **M-09** | SuperApp Ecosystem & Releases | FR-126 – FR-130, FR-134 – FR-137 | 9 | `releases/`, `super-app/`, `app/page.tsx` | `super-app.service.spec.ts` |
| **NFR** | Non-Functional Requirements | NFR-001 – NFR-025 | 25 | Platform-wide | Jest `*.spec.ts` & Flutter Tests |
| **TOTAL** | **Full System Scope** | **FR-001 – FR-140, NFR-001 – NFR-025** | **165** | **Backend, Backoffice & Mobile** | **Automated Unit, E2E & Widget Suites** |

---

## 8. Constraints & Assumptions

1. **Regulatory Boundary:** All MiniApp onboarding, capability grants, and emergency rollbacks are governed by authorized FSA/FTC administrators; partner organizations cannot self-approve capabilities or production releases.
2. **Network & Infrastructure:** Production and staging deployments run behind private/VPN-protected Harbor, Jenkins, GitLab, and Sonatype Nexus instances over HTTPS (TLS 1.2+).
3. **Mobile Store Constraints:** `NATIVE_SDK` and `FLUTTER_PACKAGE` updates that add new OS-level native permissions require a SuperApp binary rebuild (Stage 2), whereas capability revocation and `WEBVIEW` / `DEEP_LINK` updates propagate without binary re-release (Zero-Binary Rollback).
4. **Authentication & Token Isolation:** Backoffice staff sessions use JWT + RBAC, whereas developer registry CLI access (`/api/pub`, `/api/sdk`) uses scoped Personal Access Tokens (`typ: 'developer_pat'`) isolated from administrative endpoints.

---
*End of Software Requirements Specification (SRS v1.0.0)*
