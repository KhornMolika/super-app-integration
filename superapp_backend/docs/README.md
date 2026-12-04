# FSA SuperApp Documentation Hub

Welcome to the centralized documentation repository for the **FSA SuperApp Platform** (FinTech Center of General Secretariat of Non-Bank Financial Services Authority).

---

## 📁 Directory Structure

```text
docs/
├── 01-architecture.md              # System overview, components & 2-gate CI/CD model
├── 02-domain-model.md              # Core TypeORM entities, enums & ownership
├── 03-workflows.md                 # MiniApp lifecycle, pendingRevision & release assembly
├── 04-auth-and-rbac.md             # JWT, RBAC, M2M callback tokens & audience scoping
├── 05-api-reference.md             # REST API controllers & endpoint index
├── 06-deployment.md                # Docker, Jenkins pipelines, Nexus retention & Git remotes
├── 07-ui-reference.md              # Backoffice & Flutter Mobile screen inventory
├── 08-miniapp-sdk-contract.md      # Capability generator & SDK runtime contract (SDK Contract)
├── 09-qa-and-testing.md            # Manual QA guides, test files & E2E suites
├── 10-design-system.md             # Green-Gold 60-30-10 tokens, typography & dark mode
├── ERD.md                          # PostgreSQL Entity-Relationship Diagram
├── SRS.md                          # Software Requirements Specification
│
├── architecture/                   # Deep-dive specifications & schema plans
├── deployment/                     # Operational runbooks & build guides
├── guides/                         # MiniApp developer onboarding & migration guides
├── postman/                        # Postman collections & API environments
├── proposals/                      # RFCs and architectural proposals
├── qa/                             # Manual QA tester guide, flow diagram & test artifacts
└── reports/                        # Technical audit reports & optimization benchmarks
```

---

## 📚 Core Platform Docs (`01`–`10`)

| # | Document | Summary |
|---|---|---|
| 01 | [**01-architecture.md**](./01-architecture.md) | High-level system architecture, 4 MiniApp integration modes, and Gate 1 / Gate 2 model |
| 02 | [**02-domain-model.md**](./02-domain-model.md) | Entities (`MiniApp`, `MiniAppVersion`, `Role`, `CapabilityDefinition`, etc.) and lifecycle enums |
| 03 | [**03-workflows.md**](./03-workflows.md) | `DRAFT` → `TESTING` → `ACTIVE` transitions, `pendingRevision` isolation, and build assembly |
| 04 | [**04-auth-and-rbac.md**](./04-auth-and-rbac.md) | Backoffice JWT, Mobile consumer auth, Jenkins `x-callback-token`, and RBAC roles |
| 05 | [**05-api-reference.md**](./05-api-reference.md) | Complete NestJS controller & route index (links to `postman/`) |
| 06 | [**06-deployment.md**](./06-deployment.md) | Jenkins pipelines, Nexus repositories & cleanup policies, Docker, and Store publishing |
| 07 | [**07-ui-reference.md**](./07-ui-reference.md) | Page inventory for Next.js Backoffice and Flutter SuperApp Mobile |
| 08 | [**08-miniapp-sdk-contract.md**](./08-miniapp-sdk-contract.md) | **SDK Contract:** Capability generator, `FSASuperApp` SDK runtime contract, and rejection protocol |
| 09 | [**09-qa-and-testing.md**](./09-qa-and-testing.md) | QA tester guide, sample MiniApp artifacts, and Jest/Playwright/Flutter test suites |
| 10 | [**10-design-system.md**](./10-design-system.md) | Green-Gold 60-30-10 color palette, Google Sans / JetBrains Mono typography, and dark mode |
| 11 | [**11-user-flows.md**](./11-user-flows.md) | End-to-end persona journeys for Mobile Consumers, Partner Developers, and FSA Admins |
| — | [**ERD.md**](./ERD.md) | Mermaid Entity-Relationship Diagram of core database tables |
| — | [**SRS.md**](./SRS.md) | Full Software Requirements Specification |

---

## 📂 Supporting Folders

- **Architecture Deep-Dives (`architecture/`):** [SUPERAPP_MASTER_SPECIFICATION.md](./architecture/SUPERAPP_MASTER_SPECIFICATION.md), [DATABASE_SCHEMA_MASTER_PLAN.md](./architecture/DATABASE_SCHEMA_MASTER_PLAN.md), [EVALUATION-FSA-SUPERAPP-VS-ENTERPRISE-SUPERAPPS.md](./architecture/EVALUATION-FSA-SUPERAPP-VS-ENTERPRISE-SUPERAPPS.md)
- **Developer Guides (`guides/`):** [MINIAPP_INTEGRATION_GUIDE.md](./guides/MINIAPP_INTEGRATION_GUIDE.md), [STANDALONE_TO_MINIAPP_MIGRATION_GUIDE.md](./guides/STANDALONE_TO_MINIAPP_MIGRATION_GUIDE.md)
- **Deployment & Ops Runbooks (`deployment/`):** [docker-deployment-guide.md](./deployment/docker-deployment-guide.md), [SUPERAPP_BUILD_GUIDE.md](./deployment/SUPERAPP_BUILD_GUIDE.md), [GIT_MULTI_REMOTE_WORKFLOW.md](./deployment/GIT_MULTI_REMOTE_WORKFLOW.md), [STORE_PUBLISHING_PIPELINE_PLAN.md](./deployment/STORE_PUBLISHING_PIPELINE_PLAN.md), [OPERATIONS_AND_INCIDENT_RUNBOOK.md](./deployment/OPERATIONS_AND_INCIDENT_RUNBOOK.md), [ENV_AND_PORTS_MATRIX.md](./deployment/ENV_AND_PORTS_MATRIX.md)
- **API Collections (`postman/`):** [superapp-api.postman_collection.json](./postman/superapp-api.postman_collection.json), [local env](./postman/superapp-local-environment.postman_environment.json), [prod env](./postman/superapp-environment.postman_environment.json)
- **Proposals & Reports (`proposals/`, `reports/`):** [STORAGE_ARCHITECTURE_PROPOSAL.md](./proposals/STORAGE_ARCHITECTURE_PROPOSAL.md), [apk-size-optimization-report.md](./reports/apk-size-optimization-report.md), [cleanup-jenkins.md](./reports/cleanup-jenkins.md)
- **QA Artifacts (`../../docs/qa/` at monorepo root):** [TESTER_GUIDE.md](../../docs/qa/TESTER_GUIDE.md), [test-files/](../../docs/qa/test-files/README.md)
