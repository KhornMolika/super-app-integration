# 09 — QA & Testing

> Testing strategy, automated test suites, and manual QA resources across the FSA SuperApp Platform.

---

## 1. Manual QA Resources (`docs/qa/`)

- **[TESTER_GUIDE.md](./qa/TESTER_GUIDE.md)** (also [TESTER_GUIDE.pdf](./qa/TESTER_GUIDE.pdf)) — Step-by-step manual QA walkthrough on production/staging.
- **[superapp-qa-flow.jpg](./qa/superapp-qa-flow.jpg)** — Visual end-to-end QA flow diagram.
- **[qa/test-files/](./qa/test-files/README.md)** — Ready-to-upload sample archives and binaries (`ma_flutter_trust_regulator-*.zip`, `qa-native-sdk-*.aar`, `qa-native-sdk-1.0.0.xcframework.zip`, `app-release.apk`, `sample-icon.png`).

---

## 2. Automated Test Suites

### Backend (`superapp_backend`)
- **Unit & Contract Specs:** `npm test` (Jest — e.g. `ci-pipeline-contracts.spec.ts`, `capability-gate.service.spec.ts`, `artifact-retention.service.spec.ts`).
- **Release Pipeline E2E (`test/e2e-release-pipeline/`):**
  - `tier1-feature-coverage.e2e-spec.ts` — Core inclusion, `NATIVE_SDK`, `pendingRevision`, and Jenkinsfile contracts.
  - `tier2-boundary-corners.e2e-spec.ts` — Boundary conditions and fail-fast checks.
  - `tier3-cross-feature.e2e-spec.ts` — Cross-feature `debug` vs `release` isolation.
  - `tier4-real-world-e2e.e2e-spec.ts` — End-to-end release assembly scenarios.

### Backoffice (`superapp_backoffice`)
- **Playwright QA & Visual Regression:** Responsive viewport verification across mobile, tablet, and desktop breakpoints.

### Mobile (`super-app`)
- **Flutter Tests:** `flutter test` for widget, bridge, and capability handler verification.
