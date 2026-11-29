# FSA Super App — Tester Guide

As of 29 Nov 2026 · Production

This guide lets a tester check every Back Office and Super App feature on production, with ready test data for all four integration methods. Test files are in [`test-files/`](./test-files/).

- [1. Before you start](#1-before-you-start)
- [2. What is on production now](#2-what-is-on-production-now)
- [3. Test data for each integration method](#3-test-data-for-each-integration-method)
- [4. How a mini app moves](#4-how-a-mini-app-moves)
- [5. Test checklists](#5-test-checklists)
- [6. Who can do what](#6-who-can-do-what)
- [7. Reporting a bug](#7-reporting-a-bug)
- [8. When a scan or build seems stuck](#8-when-a-scan-or-build-seems-stuck)

---

## 1. Before you start

All testing happens on production at **https://app.fintechcenterfsa.com**. Prefix every app you create with `QA` and today's date (for example `QA Banking 20261201`), and delete it when you finish.

| What | Where | Notes |
| --- | --- | --- |
| Back Office | https://app.fintechcenterfsa.com | Chrome, desktop |
| Jenkins (scans and builds) | https://app.fintechcenterfsa.com/jenkins | Admins only; check here when a scan seems stuck |
| Nexus (packages and APKs) | https://app.fintechcenterfsa.com/nexus | Test APKs in `apk-test-builds`, releases in `apk-releases` |
| Backend API | https://app.fintechcenterfsa.com/api | Used by the Back Office and the Super App |
| Telegram alerts | The FSA alerts group | Join it to check that alerts arrive |

### Test accounts

| Role | Account | Organization | Use it for |
| --- | --- | --- | --- |
| Super Admin | `coffwtime@gmail.com` | FTC (platform owner) | Review, approve, test builds, go live, rollback, suspend, archive, releases |
| Org Admin | `lymoly1122@gmail.com` (Ly Moly) | Ly Moly's organization | Register and edit apps, manage the org's users, suspend own apps |
| Developer | Create one: Users, New user, role `MA_DEVELOPER`, in Ly Moly's organization | Same | Register and edit own apps only |
| Team member | Add a user to an app under Team as Viewer, Developer or Maintainer | Same | Access to that one app only |

Passwords are not stored in this repository; get them from the QA lead. A Super Admin account is only valid inside the platform owner organization (FTC). A newly created user must change their password on first sign-in; that is expected.

### You also need

- An Android phone (any 64-bit phone) to install test APKs.
- Two browser windows signed in as different roles (one normal, one incognito) to compare permissions and to check live updates.
- The files in [`test-files/`](./test-files/) (see its README).

---

## 2. What is on production now

| Item | Value |
| --- | --- |
| Live official Super App release | v1.5.3 |
| Next version (test build and release) | v1.5.4 |
| Older official build still listed | v1.5.0 |
| Org admin role | `ORG_ADMIN` only (the old `ADMIN` and `ORGANIZATION_ADMIN` roles were merged into it) |

Reference apps in Ly Moly's organization. Use them to compare against what you register, and do not change or delete them.

| App | Method | State | Settings | App row ID |
| --- | --- | --- | --- | --- |
| Nova Insurance FSA | WebView | Live, v1.0.0 | `https://mawebviewinsurance.vercel.app`; capabilities Scan QR, Location, Biometric | `47b4bcab-e672-456c-bbc3-df97bced4291` |
| Flutter Artifact | Flutter Package (archive) | Live, v1.1.2 | Package `ma_flutter_trust_regulator`, entry point `TrustRegulatorAppEntry` | `e9b9e45e-3b12-49b7-8a2a-eda02d3d9dc6` |
| Public Repo Mini App | Flutter Package (Git) | Live, v1.0.0 | `https://github.com/KhornMolika/sc-public-miniapp.git`, package `sc_public_miniapp`, entry point `PublicMiniAppEntry` | `a06aaa43-66e4-4537-ac7e-f2fc9e1255e0` |
| HR Mini App Artifact | Flutter Package (archive) | Testing, v2.0.0 | Package `fsa_hr_miniapp` | `6632e71c-21d4-4d93-a30e-42cb46e4dc49` |
| Native SDK | Native SDK | Testing, v1.0.0 | `com.fintech.vendor.spa` / `SpaBookingSdk`, Maven `com.fsa.sdk:native-sdk:1.0.0` | `85f97f61-112f-46f6-91c9-f0a686f41af1` |
| Deep Link | Deep Link | Testing, v1.0.0 | `cambodia-tax://open`, package `kh.gov.tax.etax` | `7a8665c7-5106-414d-9458-993591222d1c` |

Leftover test apps from earlier runs (safe to delete when a Super Admin is ready): `QA Rollback DL 1613` (`91ab6ed1-ab5f-4aa0-bcda-6eddd758cda8`, kept for the rollback test), `Chrome E2E 1795929454860`, `Chrome E2E 1795929008857`, `UI E2E 1795924830981`, `UI Smoke 1795924577727`.

---

## 3. Test data for each integration method

Use these values in Register mini app, step Integration. Flutter Package and Native SDK are compiled into the Super App, so they also get a test build (APK). WebView and Deep Link do not.

### WebView

The Production URL must be a site you can edit, because the domain has to be verified with a token the wizard shows, and the verification is tied to the app's own App ID (another app cannot reuse Nova's domain). Deploy the sample `ma_webview_banking` (from the `superapp-miniapps` repo) to Vercel, or use any GitHub Pages site.

| Field | Value |
| --- | --- |
| Production URL | Your site, for example `https://qa-banking-<yourname>.vercel.app` (HTTPS only) |
| Staging URL | Same URL, or a preview deployment |
| Allowed domains | Your site's domain, plus any API domain it calls |
| Domain verification | One of: meta tag `<meta name="superapp-site-verification" content="<token>">` on the home page; DNS TXT `_superapp-challenge.<domain>` = `superapp-site-verification=<token>`; or `/.well-known/superapp-miniapp-association.json` with your App ID and token |
| Capabilities | Scan QR code, Get location, Biometric auth (any mix) |

Negative checks:

- `http://` URL: refused (HTTPS only).
- A URL whose domain is not verified: cannot continue.
- A domain that resolves to a private address (for example `10.0.0.1`): refused.

### Flutter Package, uploaded archive

| Field | Value |
| --- | --- |
| Source | Upload archive |
| Archive, first version | `test-files/qa_prod_flutter_20261130-1.0.0.zip` |
| Archive, update | `test-files/qa_prod_flutter_20261130-1.0.1.zip` |
| Package name | `qa_prod_flutter_20261130` (read from the archive) |
| Version | `1.0.0`, then `1.0.1` |
| Entry point | `QaProdEntry` |

Negative checks, with files from the same folder:

| File | Expected result |
| --- | --- |
| `qa_prod_flutter_20261130-secret-1.0.0.zip` | Should fail the scan (hard-coded key). Known gap: it currently passes |
| `qa_prod_flutter_20261130_sec2-1.0.0.zip` | Scan fails: private key block found |
| `qa-nopubspec.zip` | Continue stays blocked: no `pubspec.yaml` |

### Flutter Package, Git repository

| Field | Value |
| --- | --- |
| Source | Git repository |
| Repository URL | Fork of `https://github.com/KhornMolika/sc-public-miniapp.git` |
| Branch | `main` |
| Package name | Rename `name:` in the fork's `pubspec.yaml` first, for example `qa_git_<yourname>` |
| Entry point | `PublicMiniAppEntry` |

Do not register the original repository unchanged: its package `sc_public_miniapp` is already in the Super App (Public Repo Mini App), and two apps with one package name break the test build. The form does not block this yet, so a duplicate package name is worth reporting if a build fails.

### Native SDK (Android)

| Field | Value |
| --- | --- |
| Android library (AAR) | `test-files/spa-booking-sdk-release.aar` |
| Maven group | `com.fintech.vendor` |
| Maven artifact | `spa-booking-sdk` |
| Maven version | `1.0.<n>`, a number not used before |
| Android package | `com.fintech.vendor.spa` |
| Bridge class | `SpaBookingSdk` |
| iOS fields | Leave empty (the iOS framework needs a Mac to build) |

On approval the platform publishes the AAR to Nexus and adds it to the Super App; the Spa tile then opens the booking screen with the signed-in user's id.

### Deep Link

| Field | Value |
| --- | --- |
| URL scheme | `qa<yourname>://open` (unique per app) |
| Android package | `kh.gov.tax.etax` |
| Google Play URL | `https://play.google.com/store/apps/details?id=kh.gov.tax.etax` |
| App Store URL | `https://apps.apple.com/app/cambodia-tax/id123456` |
| Web fallback URL | `https://tax.gov.kh/download` |

On a phone without the target app, opening the tile goes to the store or the web fallback.

Negative checks:

- No URL scheme: Continue stays blocked.
- `http://` as the URL scheme: the form accepts it, but the scan fails it after submit (reserved scheme).
- `http://` web fallback URL: refused, HTTPS only.
- iOS bundle ID with spaces or symbols: refused.

---

## 4. How a mini app moves

Every runtime change goes through scan and review before it is live.

```mermaid
flowchart LR
  D["Draft<br/>register, edit"] -->|submit| S["Security scan<br/>on Jenkins"]
  S -->|passes| R["Review<br/>by Super Admin"]
  S -.->|fails| D
  R -.->|changes requested| D
  R -->|Flutter, Native SDK| B["Test build (APK)"]
  B --> T["Testing<br/>on devices"]
  R -->|WebView, Deep Link| T
  T -->|pass, activate| L["Live<br/>in Super App"]
  L -->|update environment| V["New version<br/>scan and review"]
  V -->|publish| L
```

Edit info changes (name, description, logo, contacts, legal links) skip this flow and are live at once. On a live app, the owner, a Maintainer or an admin can roll back to an earlier version. A Super Admin or Org Admin can suspend it (Resume brings it back), and only a Super Admin can archive it (Restore as draft brings it back as a draft).

---

## 5. Test checklists

Work through the areas in order: each one uses an app made in the one before. Write Pass, Fail or Blocked in the Result column, and add the bug link when it fails. Rows marked *(new)* need the release that follows the 29 Nov build (commits `89cad792`, `e3df9591`, `c273335f`).

### 5.1 Sign-in and accounts

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| A-01 | Sign in with each test account | Dashboard shows the menu for that role | |
| A-02 | Wrong password | Error, no sign-in | |
| A-03 | Forgot password, enter the emailed code, set a new password | Signed in with the new password | |
| A-04 | First sign-in of a newly created user | Must change password before anything else | |
| A-05 | Stay idle on a page for 20 minutes, then click around | Still signed in | |
| A-06 | Sign out | Back to sign-in; Back button does not reopen pages | |

### 5.2 Register a mini app

Repeat for each method in [Test data](#3-test-data-for-each-integration-method).

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| R-01 | Basics without name or icon | Continue disabled with the reason | |
| R-02 | Icon 100x100, 300x200 or over 2 MB | Refused with the reason; square 128 px or more is accepted | |
| R-03 | Name or App ID that another app already uses | Refused: names and App IDs are unique | |
| R-04 | Terms or privacy link over `http://` | Refused, HTTPS only | |
| R-05 | Integration step with the test data for the method | Continue enabled | |
| R-06 | Capabilities: pick some, write a purpose for each | Purposes shown on Review & submit | |
| R-07 | Close the tab mid-wizard, open Register again | Draft offered and restored | |
| R-08 | Submit | Scan starts; app shows In review | |

### 5.3 Security scan

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| S-01 | Watch the scan after submit | Stages move to Completed without refreshing the page | |
| S-02 | Submit a failing test file (see Test data) | Scan Failed with findings; Approve is blocked | |
| S-03 | Rescan after fixing | New scan runs; old run kept in Run history | |
| S-04 | *(new)* Scan while Jenkins is busy or restarting | Stage says Waiting for Jenkins; one blue Telegram alert; no false Failed | |

### 5.4 Review (Super Admin)

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| V-01 | Request changes with a note | Developer sees the note; app back to editable | |
| V-02 | Developer resubmits | New scan, back to In review | |
| V-03 | Approve for test | Flutter and Native SDK: test build starts. WebView and Deep Link: straight to Testing | |
| V-04 | Super Admin tries to approve or activate an app they own | Refused: another admin must approve | |

### 5.5 Test build and device testing (Flutter, Native SDK)

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| T-01 | Follow the build after Approve for test | Build stages update live; takes about 5 to 10 minutes | |
| T-02 | Download test APK from the app page | File downloads (about 30 MB) | |
| T-03 | Install on an Android phone and sign in | The app's tile opens it, with a Testing badge | |
| T-04 | Capabilities in the app (camera, location, biometrics) | Consent prompt names the app and its purpose | |
| T-05 | Pass testing, then Activate | App is Live in the Super App catalog | |

### 5.6 Official release (Super Admin)

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| L-01 | Releases page | Shows the live version (v1.5.3), the next version (v1.5.4) and older builds | |
| L-02 | Verify & build release | Release build runs (about 6 to 7 minutes); new version appears when done | |
| L-03 | Download the release APK | `superapp-release-v<version>.apk` downloads | |
| L-04 | Compare two releases | Mini apps, capabilities and files that changed | |

### 5.7 Edit info and Update environment *(new)*

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| E-01 | App page | Read only; buttons Edit info and Update environment | |
| E-02 | Edit info: change name, tagline, description, logo, support email, legal links | Saved and live at once, no review | |
| E-03 | App ID and URL slug on Edit info | Shown locked; renaming keeps both | |
| E-04 | Update environment on a live app: change a runtime field | Change summary lists old and new; Submit for review creates a new version | |
| E-05 | While that version is in review | Live version keeps serving on phones | |
| E-06 | Change only the audience on a live app | Goes through review, not applied at once | |
| E-07 | Two admins open Update environment; one saves | The other sees Load latest | |

### 5.8 Versions and rollback

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| B-01 | Approve and publish the new version | Version list shows new as Active, old as Previous | |
| B-02 | Roll back to the previous version | Old values are live again on phones | |
| B-03 | Roll forward to the newer version | Newer values are live | |
| B-04 | Discard a version still in review | Live version unchanged | |

### 5.9 Suspend, archive, restore, delete

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| X-01 | Org Admin suspends own live app | Hidden in the Super App; Telegram alert | |
| X-02 | Resume | Visible again; Telegram alert | |
| X-03 | Org Admin asks to archive a suspended app; Super Admin declines | Request cleared, app stays suspended | |
| X-04 | Super Admin archives, then Restore as draft | Archived, then back to Draft | |
| X-05 | Delete a draft | Gone (page answers not found) | |
| X-06 | Try to delete a live app | Refused | |
| X-07 | Delete permanently an archived app (type its App ID) | Gone with its files | |

### 5.10 Team, users and organizations

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| U-01 | Add a team member as Viewer, then Developer, then Maintainer | Each sees exactly what [Who can do what](#6-who-can-do-what) says | |
| U-02 | Transfer ownership | New owner gets Owner rights | |
| U-03 | Org Admin views Mini apps and Users | Only their own organization | |
| U-04 | Create, edit, deactivate a user | Deactivated user cannot sign in | |
| U-05 | Organizations: create, edit, deactivate (Super Admin) | Changes shown in the list | |

### 5.11 Notifications and Telegram

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| N-01 | Submit, approve, fail a scan, suspend, resume | Bell notification for each, for the right people | |
| N-02 | Same events in the Telegram group | One card each; red for failures, green for success, blue for information | |
| N-03 | *(new)* Mark notifications read in one tab | Other open tab updates too | |

### 5.12 Live updates *(new)*

Open the same page in two windows signed in as different roles.

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| Y-01 | Change an app in window 1 | Window 2 updates within about 1 second, without refresh | |
| Y-02 | Same on Mini apps list, Users, Organizations, Issues, Releases, Audit log | Each list updates | |
| Y-03 | Window 2 is a user with no access to that app | Window 2 shows nothing about it | |
| Y-04 | Turn Wi-Fi off for 1 minute, change something elsewhere, turn it on | Page catches up by itself | |

### 5.13 Other pages

| ID | Check | Expected | Result |
| --- | --- | --- | --- |
| O-01 | Capabilities: propose a capability, review it | Proposal moves through its stages | |
| O-02 | Banners: create, reorder, hide | Shown in the Super App home | |
| O-03 | Audit logs: filter by action and user | Matching rows | |
| O-04 | Issues: filter by severity and status | Matching rows | |
| O-05 | Settings: Telegram, access tokens, CI/CD timing, retention | Saved and kept after reload | |
| O-06 | Sandbox preview of a WebView app | App runs in the phone frame | |

---

## 6. Who can do what

What each role may do on one mini app. Check both sides: allowed actions work, and the rest are hidden or refused. An Org Admin acts only on apps in their own organization; a Developer only on apps they own; a team member only on the app they were added to.

| Action | Super Admin | Org Admin | Developer (owner) | Team Maintainer | Team Developer | Team Viewer |
| --- | --- | --- | --- | --- | --- | --- |
| Register an app | Yes | Yes | Yes | No | No | No |
| View the app, its scans, builds and versions | Yes | Yes | Yes | Yes | Yes | Yes |
| Edit info, Update environment | Yes | Yes | Yes | Yes | Yes | No |
| Submit for review, roll back a version | Own apps | Yes | Yes | Yes | No | No |
| Manage the team | Yes | Yes | Yes | Yes | No | No |
| Approve, request changes, test, activate, publish | Yes, not on own apps | No | No | No | No | No |
| Suspend, resume | Yes | Yes | No | No | No | No |
| Ask to archive a suspended app | No (archives directly) | Yes | No | No | No | No |
| Archive, restore, delete permanently | Yes | No | No | No | No | No |
| Delete a draft | Yes | Yes | Yes | No | No | No |
| Users and organizations | All | Own organization | No | No | No | No |
| Releases: verify and build | Yes | View only | View only | View only | View only | View only |
| Audit logs | Yes | Yes | No | No | No | No |

---

## 7. Reporting a bug

One bug per report, with:

1. The checklist ID (for example E-04) and a one-line title.
2. Your account's role and the app's name and ID (the ID is the last part of the app page's URL).
3. Integration method.
4. Steps, what you expected and what happened.
5. Time it happened (ICT) and a screenshot.
6. For a scan or build problem: the Jenkins build number from the app's Run history, and the Telegram message if one came.

### Known issues, already reported (29 Nov)

Do not report these again; do note if one of them is now fixed.

| Area | Issue |
| --- | --- |
| Scan | A Play Store fallback URL on a non-store domain passes the store URL audit |
| Scan | A fake AWS-style key (`qa_prod_flutter_20261130-secret-1.0.0.zip`) is not flagged |
| Register | A Git repository without `pubspec.yaml` is accepted |
| Register | `http://` is accepted as a Deep Link scheme by the form (the scan catches it) |
| Register | Detect from code ignores capabilities declared in a WebView association file |
| Register | A capability without a purpose gets a generic purpose with the internal id (for example `scan_qr_code`) |
| Review | A Super Admin can start testing on an app they own (approve and activate are correctly refused) |
| Review | Approve for test on a WebView or Deep Link app uses up a Super App test version with no build |
| Versions | Discard on your own version in review opens a Reject Revision dialog |
| Releases | Verify & build release starts a production build without asking to confirm |
| Archive | Delete permanently asks for the App ID in a field labelled Reason / Decision Notes |

---

## 8. When a scan or build seems stuck

A Deep Link scan normally finishes in about 15 seconds once Jenkins starts it; a Flutter test build takes about 5 to 10 minutes.

1. Open the app's Run history and note the scan or build number.
2. A Super Admin opens Jenkins and finds the job for the method: `miniapp-validation-webview`, `miniapp-validation-flutter-package`, `miniapp-validation-native-sdk`, `miniapp-validation-deep-link`, `superapp-test-build`, `superapp-release-build` or `superapp-sandbox-build`.
3. If the build log says `Waiting for next available executor` or `Pausing (shutting down)`, Jenkins is in "Prepare for shutdown" and starts nothing until it restarts or the shutdown is cancelled (Manage Jenkins). This is what made QA Rollback DL 1613's scan report "timed out after 15 minutes" on 29 Nov; the scan passed in 13 seconds once Jenkins restarted.
4. Do not rescan while Jenkins is held up: each rescan queues another build behind the stuck one. After the next release (*(new)*, check S-04), the platform waits for Jenkins instead and shows "Waiting for Jenkins" on the scan.
