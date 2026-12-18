# Super App Back Office — Tester Guide

Short, scenario-based checklist for [https://app.fintechcenterfsa.com/](https://app.fintechcenterfsa.com/) covering every integration method and condition.

![SuperApp Mini-App Lifecycle & QA Flow](./superapp-qa-flow.jpg)

## Setup
- **Back Office URL:** [https://app.fintechcenterfsa.com/](https://app.fintechcenterfsa.com/)
- **Accounts (2 browsers):** **MA Developer** (register, submit, update) + **Super Admin** (review, approve, build, rollback).
- **Phone / Device:**
  - **Android:** 64-bit Android phone (or Android Studio Emulator on Mac/Windows) for `.apk` verification.
  - **iOS / MacBook:** Backoffice & Web Sandbox work in any Mac browser. Android `.apk` and `.aar` files cannot run on iPhone — on iOS, test Deep Link using an already-installed iOS app (e.g. Telegram `tg://`) or test the App Store / Fallback URL when uninstalled.
- **Icon:** Any square PNG/JPG ≥ 128×128 px (or use [`test-files/sample-icon.png`](./test-files/sample-icon.png)).
- **Test Files Folder:** [`test-files/`](./test-files/README.md)

---

## Demo Artifacts & Test Resources

| Resource | Complete Test Values |
| --- | --- |
| **Native SDK** | **App Name:** `QA Native SDK App` *(or `Native SDK App`; App ID derived from package `com.fsa.qa.nativesdk`)* <br>**Android AAR:** [`test-files/qa-native-sdk-1.0.0.aar`](./test-files/qa-native-sdk-1.0.0.aar) & [`test-files/qa-native-sdk-1.0.1.aar`](./test-files/qa-native-sdk-1.0.1.aar) (package `com.fsa.qa.nativesdk`, class `QaNativeSdk`, Maven `com.fsa.sdk:qa-native-sdk:1.0.0`) <br>**iOS XCFramework:** [`test-files/qa-native-sdk-1.0.0.xcframework.zip`](./test-files/qa-native-sdk-1.0.0.xcframework.zip) (`iosModuleName: QaNativeSdk`, `iosTypeName: QaNativeSdkView`) <br>*(Live Lotus Spa reference: `Lotus Spa`, `com.fintech.vendor.spa`, class `SpaBookingSdk`, Maven `com.fsa.sdk:native-sdk:1.0.0`)* |
| **Flutter Package Artifact** | **App Name:** `Trust Regulator QA` *(derived from `pubspec.yaml` name `ma_flutter_trust_regulator`, entry `TrustRegulatorAppEntry`)* <br>**Archive Directory:** [`test-files/`](./test-files/README.md) <br>**Test Zips:** [`test-files/ma_flutter_trust_regulator-1.1.2.zip`](./test-files/ma_flutter_trust_regulator-1.1.2.zip) (v1) & [`test-files/ma_flutter_trust_regulator-1.1.3.zip`](./test-files/ma_flutter_trust_regulator-1.1.3.zip) (v2) |
| **Flutter Package Source Repositories** | **Public App Name:** `SC Public MiniApp` · **URL:** [https://github.com/FTC-GS-FSA/sc-public-miniapp.git](https://github.com/FTC-GS-FSA/sc-public-miniapp.git) (branches `main` → `staging`, entry `PublicMiniAppEntry`) <br>**Private App Name:** `SC Private MiniApp` · **URL:** `git@github.com:FTC-GS-FSA/sc-private-miniapp.git` (entry `MiniAppEntry`, requires deploy key) |
| **WebView MiniApp (Live Reference)** | **App Name:** `Nova Insurance FSA` · **App ID:** `com.fsa.nova_insurance_fsa` <br>**Web App URL:** [https://mawebviewinsurance.vercel.app](https://mawebviewinsurance.vercel.app) · **Allowed Domain:** `mawebviewinsurance.vercel.app` <br>**Verification Token:** `tok_live_c1515393d82a6285e975fc8922041191` <br>**Capabilities:** `get_location`, `take_photo`, `biometric_auth`, `scan_qr_code`, `secure_storage` *(note: Nova's token is bound to Nova's App ID; use your own URL/token for new WebView apps)* |
| **Deep Link MiniApp** | **App Name:** `Cambodia E-Tax QA` · **URL Scheme:** `cambodia-tax://declarations/new` · **Package Name:** `kh.gov.tax.etax` · **iOS Bundle ID:** `kh.gov.tax.etax` <br>**Play Store URL:** [https://play.google.com/store/apps/details?id=kh.gov.tax.etax](https://play.google.com/store/apps/details?id=kh.gov.tax.etax) <br>**App Store URL:** [https://apps.apple.com/app/id6448920192](https://apps.apple.com/app/id6448920192) · **Fallback URL:** [https://tax.gov.kh/download](https://tax.gov.kh/download) |

> **Tip:** Tagline, Description, Terms of Service, and Privacy Policy are **optional** for quick QA runs — include them (e.g. via **Use a template**) on at least 1 full E2E pass to verify Store & Legal display. If an App Name/ID is already taken, delete the old archived app first or append a suffix (e.g. `QA 2`).

---

## 1. WebView
- **Need:** Live HTTPS URL (e.g. `ma_webview_banking` deployed on Vercel with `MINIAPP_APP_ID` + `MINIAPP_VERIFICATION_TOKEN` env vars).
- **Pass flow:**
  1. Register with HTTPS URL → copy token → verify domain (**DNS TXT** if you own DNS, **HTML Meta Tag** for Vercel/GitHub Pages, or **`.well-known/superapp-miniapp-association.json`**) → **Save Draft**, reload, resume & **Submit**.
  2. Scan passes → **Approve** → **Activate** (`LIVE`) → open in Super App.
  3. **Update** URL or add a capability → **Publish** → **Rollback** to v1 → verify v1 restored.
  4. **Suspend** (hidden in phone) → **Resume** (visible) → **Archive** → **Restore as Draft** → **Delete**.
- **Negative conditions:**
  - `http://` URL → refused.
  - Unverified domain (or another app's verified URL) → **Verify** fails (`appId mismatch` / blocked).

---

## 2. Flutter Package (Upload Archive)
- **Need:** [`ma_flutter_trust_regulator-1.1.2.zip`](./test-files/ma_flutter_trust_regulator-1.1.2.zip) (v1), [`ma_flutter_trust_regulator-1.1.3.zip`](./test-files/ma_flutter_trust_regulator-1.1.3.zip) (v2), [`qa-nopubspec.zip`](./test-files/qa-nopubspec.zip), [`qa_prod_flutter_20261130_sec2-1.0.0.zip`](./test-files/qa_prod_flutter_20261130_sec2-1.0.0.zip). *(Entry: `TrustRegulatorAppEntry`)*
- **Pass flow:**
  1. Register with `1.1.2.zip` + capabilities (with `purpose`) → **Save Draft** → reload & **Submit**.
  2. Scan passes → **Request Changes** (Super Admin) → **Resubmit** (Org Admin) → **Approve**.
  3. Trigger **Test Build** → status stays `TESTING` (never `LIVE`) → install test APK → open mini-app & check capability `purpose` prompt + `v1.1.2` → **Pass Testing** (`TEST_PASSED`).
  4. **Activate** (`TEST_PASSED` → `ACTIVE`) → trigger **Release Build** → status becomes `LIVE` (`1.1.2`). *(Apps must be Activated before Release Build, otherwise `superapp-release-build` excludes them.)*
  5. **Update** with `1.1.3.zip` → verify table keeps `1.1.2` **Live** and `1.1.3` as **Next version** → Approve → Test Build → Release (`v1.1.3` on phone).
  6. **Rollback** to `1.1.2` → next build reverts phone to `1.1.2` → **Suspend / Resume / Archive / Restore / Delete**.
- **Negative conditions:**
  - Upload [`qa-nopubspec.zip`](./test-files/qa-nopubspec.zip) → **Continue** stays blocked.
  - Submit [`qa_prod_flutter_20261130_sec2-1.0.0.zip`](./test-files/qa_prod_flutter_20261130_sec2-1.0.0.zip) → scan fails (secret detected) & blocks approval.
  - **Request Changes** on a submission → version becomes `CHANGES_REQUESTED` (view feedback + **Revert to Draft** only; no edit/resubmit) → **Revert to Draft** → edit → **Submit**. Cannot build until reverted, edited and re-approved.
  - **Delete revision** on a live/suspended app's revision only when the revision row is `DRAFT` (not in review); the live version stays `LIVE`.
- **Suspended / published / rollback:**
  - Suspend only a `LIVE` app. A revision can be published while suspended: the app stays hidden (`SUSPENDED`) until **Resume**.
  - Resume requires a `PASSED` scan of the serving version that passed after the suspension (rescan if needed); compiled apps also need that version in a shipped Super App release.
  - **Rollback** targets only a `PREVIOUS` version with a `PASSED` scan; the displaced version becomes `DEPRECATED`. On a suspended app rollback-and-resume rescans when the target scan predates the suspension and resumes only after `PASS`.
  - Org Admin / maintainer can **Request rollback**; Super Admin approves or declines; requester can cancel.

---

## 3. Flutter Package (Git Repository)
- **Need:**
  - **Public Repo (`SC Public MiniApp`):** [https://github.com/FTC-GS-FSA/sc-public-miniapp.git](https://github.com/FTC-GS-FSA/sc-public-miniapp.git) (`main` = v1, `staging` = v2; entry `PublicMiniAppEntry`).
  - **Private Repo (`SC Private MiniApp`):** `git@github.com:FTC-GS-FSA/sc-private-miniapp.git` (branches `main` = v1, `staging` = v2; entry `MiniAppEntry`, requires deploy key).
- **Pass flow (Public):**
  1. Register with `main` (select `PublicMiniAppEntry`) → Scan → **Approve** → **Test Build** → **Pass Testing** → **Activate** → **Release Build**.
  2. **Update** branch to `staging` → Approve → Build → Activate → Release → **Rollback** to `main` → **Delete**.
- **Pass flow (Private):**
  1. Select **Private** access → generate SSH Deploy Key in Backoffice → copy public key → add it in GitHub repo **Settings → Deploy keys** → verify connection (`MiniAppEntry` detected).
  2. Register with `main` → Scan → **Approve** → **Test Build** → **Pass Testing** → **Activate** → **Release Build**.
  3. **Update** branch to `staging` → Approve → Build → Release → **Rollback** to `main` → **Delete**.
- **Negative condition:**
  - Private repo without deploy key on GitHub → scan/fetch fails; add deploy key → passes.

---

## 4. Native SDK (Android AAR & iOS XCFramework)
- **Need:** [`qa-native-sdk-1.0.0.aar`](./test-files/qa-native-sdk-1.0.0.aar) (v1), [`qa-native-sdk-1.0.1.aar`](./test-files/qa-native-sdk-1.0.1.aar) (v2), Package `com.fsa.qa.nativesdk`, Class `QaNativeSdk`; optional iOS artifact [`qa-native-sdk-1.0.0.xcframework.zip`](./test-files/qa-native-sdk-1.0.0.xcframework.zip) (`iosModuleName: QaNativeSdk`, `iosTypeName: QaNativeSdkView`, auto-detected on upload).
- **Pass flow:**
  1. Register with `1.0.0.aar` (and optionally `qa-native-sdk-1.0.0.xcframework.zip` for iOS inspection) → Scan passes → **Approve** → **Test Build** (Android phone shows `Version 1.0.0`) → **Pass Testing** → **Activate** → **Release Build**.
  2. **Update** with `1.0.1.aar` → Approve → Test Build (phone shows `Version 1.0.1`) → Release → **Rollback** to `1.0.0` → **Delete**.

---

## 5. Deep Link
- **Need:**
  - **Option A (Dummy Receiver APK — `cambodia-tax://`):** Install [`test-files/app-release.apk`](./test-files/app-release.apk) (`kh.gov.tax.etax`) on your Android phone (or Mac Android Emulator), and use `cambodia-tax://declarations/new` (v1) / `cambodia-tax://declarations/history` (v2) with Fallback [https://tax.gov.kh/download](https://tax.gov.kh/download).
  - **Option B (Existing App — Telegram):** Scheme `tg://resolve?domain=telegram` (v1), `tg://resolve?domain=durov` (v2), Fallback [https://telegram.org](https://telegram.org).
- **Pass flow (Phone & Web Sandbox):**
  1. **Web Sandbox (Browser):** Open the MiniApp → displays the built-in Deep Link simulator (URL scheme, package ID, store links, fallback URL) with no APK needed.
  2. **Phone (Installed):** Register → Scan passes → **Approve** → **Activate** (no SuperApp APK rebuild needed) → opens **Cambodia E-Tax (Test)** directly on phone.
  3. **Phone (Uninstalled / Fallback):** Uninstall **Cambodia E-Tax (Test)** → open MiniApp again → verifies Play Store / Fallback URL flow.
  4. **Update / Rollback / Lifecycle:** **Update** scheme → Publish → **Rollback** to v1 → **Suspend / Resume / Archive / Restore / Delete**.
- **Negative condition:**
  - `http://` as URL scheme → scan fails after submit.

### iOS Deep Link Quick Guide (iPhone / MacBook)
- **Ready-to-use URL Schemes (already on iPhone):**
  - **Telegram:** `tg://resolve?domain=telegram` · Bundle ID: `ph.telegra.Telegraph` · App Store: [id686449807](https://apps.apple.com/app/id686449807)
  - **Google Maps:** `comgooglemaps://?q=Phnom+Penh` · Bundle ID: `com.google.Maps` · App Store: [id585027354](https://apps.apple.com/app/id585027354)
  - **YouTube:** `youtube://` · Bundle ID: `com.google.ios.youtube` · App Store: [id544007664](https://apps.apple.com/app/id544007664)
  - **WhatsApp:** `whatsapp://send?text=Hello` · Bundle ID: `net.whatsapp.WhatsApp` · App Store: [id310633997](https://apps.apple.com/app/id310633997)
  - **Apple Maps *(built-in)*:** `maps://?q=Phnom+Penh` · Bundle ID: `com.apple.Maps`
- **Verify a scheme in 10 seconds:** Open **Safari** on iPhone → enter the scheme (e.g. `tg://resolve?domain=telegram`) → tap **Go**. If iOS asks *"Open in [App]?"*, it works.
- **Find another iOS app's scheme:** Check `Info.plist` → `CFBundleURLTypes` → `CFBundleURLSchemes` (or unzip an `.ipa` on Mac and inspect `Payload/<App>.app/Info.plist`).

---

## 6. Backoffice UI & Notifications QA
- **Edit Info (`.../edit`) & Legal Policy (`Link` / `Text`):**
  - Choosing **Text** does not require a URL; apps with saved Text and no URL open directly on the **Text** tab.
  - Clicking **Preview** swaps the editor in-place inside the same card (no extra card below).
  - Read-only **App Detail** view hides `*` required markers (shown only on Create/Edit).
- **Archive MiniApp Modal:**
  - Both the **MiniApps List** (`...` menu) and **Detail** page show the same 4 Quick Reasons (including *Test registration, no longer needed*).
- **Notifications (`/notifications`):**
  - Checkboxes are hidden by default; click **Select** in the header to show per-row checkboxes and **Select all on page**.
  - **Mark as read (N)** updates selected items; **Delete (N)** opens a danger confirmation dialog before deleting.
  - Verify both **Light** and **Dark** modes.
