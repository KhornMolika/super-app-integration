# MiniApp Integration Guide

> **Document Version:** `1.0`  
> Complete onboarding and technical integration guide for MiniApp owners and developers integrating with the **FSA SuperApp Platform**.  
> Converting an existing standalone app? Also see [STANDALONE_TO_MINIAPP_MIGRATION_GUIDE.md](./STANDALONE_TO_MINIAPP_MIGRATION_GUIDE.md).  
> For low-level bridge specifications, see [08-miniapp-sdk-contract.md](../08-miniapp-sdk-contract.md).

---

## 1. Kickoff & Discovery Checklist (SuperApp Team ↔ MiniApp Team)

Before writing integration code or registering in Backoffice, the **SuperApp team** and **MiniApp team** should align on these 5 areas in a kickoff meeting:

| Topic | Questions to Ask | Why It Matters |
|---|---|---|
| **1. Tech Stack & Current State** | • Is this a brand-new MiniApp or an **existing standalone app**?<br/>• What is the tech stack: **Flutter**, **Web (React/Next.js/Vue/HTML)**, **Native (Kotlin/Java, Swift/Obj-C)**, or **React Native**?<br/>• If standalone, is it already live on Google Play / App Store? | Determines your integration method (`FLUTTER_PACKAGE`, `WEBVIEW`, `NATIVE_SDK`, or `DEEP_LINK`) and whether you need the [Standalone Migration Guide](./STANDALONE_TO_MINIAPP_MIGRATION_GUIDE.md). |
| **2. Audience & Auth** | • Who are the users: **`PUBLIC`**, **`ALL_FSA_STAFF`**, or **`ORGANIZATION_ONLY`**?<br/>• Does it need SuperApp user identity / JWT verification, or is it public/unauthenticated? | Sets `targetAudience` and decides whether you need the SuperApp SDK auth flow + JWKS verification. |
| **3. Device Capabilities & Home Widget** | • Which device features does it need (`get_location`, `scan_qr_code`, `take_photo`, `photo_library`, `biometric_auth`, `nfc`, `secure_storage`)?<br/>• Does it need a **Home Widget** card on the SuperApp home screen? | Every capability must be declared in Backoffice for CI Gate 1 and the JIT permission prompt. Missing host capabilities require a **Capability Proposal** first. |
| **4. Size, Assets & Release Cadence** | • Does the app bundle heavy PDFs, images, or offline data?<br/>• Do you need **instant daily updates**, or can updates wait for SuperApp releases? | Heavy assets inflate the SuperApp APK/IPA—offload them to CDN/storage or use **`WEBVIEW`** (0 MB binary impact, instant deploys). |
| **5. Source Delivery, Legal & Ops** | • Will you deliver via **Git repo** (public or private with deploy key/PAT) or **`.zip` artifact**?<br/>• Who owns **Terms of Service**, **Privacy Policy**, support email, and alert Telegram chat? | Required before submitting to CI Gate 1 and Stage 1 QA. |

---

## 2. Choose Your Integration Method

| Method | Best For | Binary Size Impact | Independent Updates | Web (`superapp-web`) |
|---|---|---|---|---|
| **`FLUTTER_PACKAGE`** | Native-feeling Flutter UIs sharing the SuperApp engine & theme | Medium (Dart code + bundled assets) | Requires SuperApp test/release build | Yes |
| **`WEBVIEW`** | Content-heavy apps, forms, portals, or existing web apps | **0 MB** | **Instant** (deploy your web host anytime) | Yes |
| **`NATIVE_SDK`** | Existing Android (`.aar`) / iOS (`.xcframework`) native libraries | High (native binaries) | Requires SuperApp build | No (Mobile only) |
| **`DEEP_LINK`** | Existing standalone mobile apps on Play Store / App Store | **0 MB** | Independent app-store releases | Fallback URL |

---

## 3. What the SuperApp Provides (Platform Services)

Before diving into your specific integration method, review the shared services the SuperApp host exposes to MiniApps:

### 3.1 Authentication & User Identity
- **Short-lived MiniApp JWT:** The SuperApp exchanges the user's session for a short-lived RS256 token (~10 minutes) scoped with `aud = <your appId>`.
- **User Profile Claims:** Includes `sub` (user ID), `name`, `email`, and optional `phoneNumber`, `avatarUrl`, and `organizationName`.
- **Backend Verification (Mandatory for authenticated MiniApps):** If your MiniApp sends the SuperApp JWT to its own backend (across any tier), that backend **must** verify the RS256 signature against `https://app.fintechcenterfsa.com/api/auth/jwks`, and validate `aud == <your appId>`, `iss`, and `exp` before trusting any claim. *(Purely static/unauthenticated MiniApps with no backend do not need server-side JWT verification.)*
  > **Warning:** Never base64-decode JWT claims without verifying the signature and `aud`. Skipping JWKS verification allows attackers to forge any user identity; skipping `aud` allows tokens from another MiniApp to be replayed against your backend; skipping `exp` allows expired tokens to be reused.

### 3.2 Navigation, Host UI & Home Widget
- **Exit / Close:** Every MiniApp must return cleanly to the SuperApp shell (`onExit` / `navigation.close()` in Flutter, `FSASuperApp.close()` in WebView, `onClose()` / `completion()` in Native SDK, or `returnToSuperApp()` in Deep Link).
- **System Toast:** Show native non-blocking toast messages (`navigation.showToast()` in Flutter, `FSASuperApp.showToast()` in WebView).
- **Home Widget (optional):** Flutter MiniApps can export a compact card widget accepting `{VoidCallback? onOpen}` for the SuperApp Home screen.

### 3.3 Device Capabilities (`CapabilityKeys`) & Secure Storage
MiniApps cannot access device hardware or Keychain/Keystore directly—calls go through the SuperApp's JIT permission gate and must be declared in Backoffice. (If you need a capability not listed here, submit a **Capability Proposal** in Backoffice first.)

| Key | Purpose |
|---|---|
| `get_location` | Device's current GPS position |
| `scan_qr_code` | Full-screen QR/barcode scanner |
| `take_photo` | Open camera and capture a photo |
| `photo_library` | Pick an existing photo from the gallery |
| `biometric_auth` | Fingerprint, face, or device PIN confirmation (a refusal throws an error, never `false`) |
| `nfc` | Read an NFC tag or contactless card |
| `secure_storage` | Encrypted per-MiniApp key/value storage (Keychain / Keystore) |

### 3.4 Capability Error Codes (`CapabilityErrorCodes`)
- `CAPABILITY_UNSUPPORTED` — Not supported by the user's current SuperApp version.
- `CAPABILITY_NOT_APPROVED` — Not declared or not approved for this MiniApp in Backoffice.
- `PERMISSION_DENIED` — User or OS denied the device permission.
- `CANCELLED` — User closed the scanner, picker, or prompt without a result.
- `CAPABILITY_UNAVAILABLE` — Hardware/service unavailable (e.g., no NFC chip or GPS disabled).
- `INVALID_PARAMS` — Missing or malformed capability parameters.
- `CAPABILITY_ERROR` — Unexpected bridge/runtime error.

---

## 4. Method 1: Flutter Package (`FLUTTER_PACKAGE`)

### 4.1 Get & Configure the SDK
1. Generate a **Developer Personal Access Token (PAT)** in Backoffice (**Settings → Developer Tokens**).
2. Register the token with Dart `pub`:
   ```bash
   dart pub token add https://app.fintechcenterfsa.com/api/pub
   # Paste your Developer PAT when prompted
   ```
3. Add `fsa_superapp_miniapp_flutter_sdk` to your `pubspec.yaml` and run `flutter pub get`:
   ```yaml
   name: my_miniapp # Must match ^[a-z_][a-z0-9_]{0,63}

   environment:
     sdk: ">=3.0.0 <4.0.0" # Must be compatible with SuperApp host Dart SDK (3.12.0)

   dependencies:
     flutter:
       sdk: flutter
     fsa_superapp_miniapp_flutter_sdk:
       hosted: https://app.fintechcenterfsa.com/api/pub
       version: ^1.0.0
   ```

> **Host Compatibility Rules (Checked at Upload & CI Gate 1):**
> - **Dart SDK Bounds:** `environment.sdk` must include the SuperApp host Dart SDK (`3.12.0`, Flutter `3.44.0`) — use `>=3.0.0 <4.0.0` or `^3.12.0`.
> - **Shared Pub Dependencies:** Any package you depend on that is also used by the SuperApp host (`share_plus: ^13.3.1`, `flutter_riverpod: ^3.4.3`, `go_router: ^18.0.1`, `dio: ^5.11.1`, `geolocator: ^14.0.3`, `image_picker: ^1.1.2`, `webview_flutter: ^4.10.0`, `mobile_scanner: ^7.4.2`, `local_auth: ^3.0.2`, `nfc_manager: ^3.3.0`, etc.) **must** have a version constraint compatible with the host's `pubspec.yaml`. Incompatible constraints (e.g., `share_plus: ^10.0.0` vs host `^13.3.1`) are rejected at upload.
> - **Reserved Package Names:** Do not name your package `mobile_super_app`, `flutter`, `flutter_test`, `flutter_localizations`, `fsa_superapp_miniapp_flutter_sdk`, or any existing host dependency name.
> - **OS Permissions:** Any OS permission added in `AndroidManifest.xml` / `Info.plist` or pulled in by a plugin must be declared and approved in Backoffice **Capabilities**.

### 4.2 Expose the Entry Widget (`lib/<package_name>.dart`)
Create `lib/<package_name>.dart` (for example, `lib/my_miniapp.dart`) and export your root entry widget. **Do not** export `lib/main.dart`.

- Name your root widget `MiniAppEntry` (or `typedef MiniAppEntry = MyRootWidget;`), **or** export your custom widget class and select it in Backoffice's **Entry Widget Class** field.
- Accept `{VoidCallback? onExit}` in its constructor so the SuperApp host can pop back cleanly.
- Extend `StatelessWidget`, `StatefulWidget`, or `MiniAppWidget` (`buildMiniApp(BuildContext context, MiniAppContext appCtx)`).

```dart
// lib/my_miniapp.dart
library my_miniapp;

export 'src/my_entry.dart';
```

```dart
// lib/src/my_entry.dart
import 'package:flutter/material.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart';

class MiniAppEntry extends StatelessWidget {
  final VoidCallback? onExit;

  const MiniAppEntry({super.key, this.onExit});

  @override
  Widget build(BuildContext context) {
    final superApp = FSASuperApp.maybeOf(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('My MiniApp'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => onExit != null ? onExit!() : superApp?.navigation.close(),
        ),
      ),
      body: const Center(child: Text('Hello from MiniApp')),
    );
  }
}
```

> **Assets rule:** Always pass `package: '<package_name>'` (e.g. `Image.asset('assets/logo.png', package: 'my_miniapp')`), otherwise Flutter looks in the host SuperApp's asset bundle and fails at runtime.

### 4.3 Use SuperApp Auth
Access `FSASuperApp.of(context).auth` inside any widget:
```dart
final auth = FSASuperApp.of(context).auth;

// Short-lived JWT (~10 min) scoped to this MiniApp (aud = your appId)
final token = await auth.getAccessToken();

// Signed-in user info parsed from the token claims
final user = await auth.getCurrentUser();
// user.id, user.displayName, user.email, user.phoneNumber, user.avatarUrl, user.organizationName
```
> **Backend verification:** Send `token` as `Authorization: Bearer <token>` to your MiniApp backend and verify its RS256 signature against the SuperApp JWKS (`https://app.fintechcenterfsa.com/api/auth/jwks`), checking `aud == <your appId>`.

### 4.4 Use Capabilities & Host Callbacks
Check availability with `canIUse`, then call typed capability helpers or `requestCapability`:
```dart
final caps = FSASuperApp.of(context).capabilities;

if (await caps.canIUse('get_location')) {
  try {
    final data = await caps.requestCapabilityMap('get_location', {'accuracy': 'high'});
  } on CapabilityUnsupportedException catch (e) {
    // Capability not supported on this SuperApp version or not approved for this MiniApp
  } on CapabilityException catch (e) {
    // User denied permission or capability failed (check e.code, e.message)
  }
}

// Per-MiniApp encrypted Keychain/Keystore storage:
await caps.setSecureStorage('draft_id', '123');
final val = await caps.getSecureStorage('draft_id');
await caps.removeSecureStorage('draft_id');
```

**Host callbacks & Home Widget:**
- **Close / Toast:** Call `onExit?.call()` or `FSASuperApp.of(context).navigation.close()`, and `navigation.showToast('Saved!')`.
- **Optional Home Widget:** Export a public widget class accepting `{VoidCallback? onOpen}` and enter its class name in Backoffice (**Has Home Widget**).

### 4.5 Local Testing (`FSAMiniAppSandboxRunner`)
Test your MiniApp standalone with `flutter run` and hot reload using `FSAMiniAppSandboxRunner`:
```dart
// lib/main.dart (for local dev only — do NOT export from lib/my_miniapp.dart)
import 'package:flutter/material.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart';
import 'package:my_miniapp/my_miniapp.dart';

void main() {
  runApp(
    const MaterialApp(
      home: FSAMiniAppSandboxRunner(
        miniApp: MiniAppEntry(),
        mockCapabilities: CapabilityKeys.all,
      ),
    ),
  );
}
```

---

## 5. Method 2: WebView (`WEBVIEW`)

### 5.1 Get & Configure the SDK
1. Generate a **Developer PAT** in Backoffice (**Settings → Developer Tokens**).
2. Add `.npmrc` to your web project:
   ```ini
   @fsasuperapp:registry=https://app.fintechcenterfsa.com/api/sdk/
   //app.fintechcenterfsa.com/api/sdk/:_authToken=<YOUR_DEVELOPER_PAT>
   ```
3. Install `@fsasuperapp/miniapp-web-sdk`:
   ```bash
   npm install @fsasuperapp/miniapp-web-sdk@^1.1.0
   ```

### 5.2 Initialize the Bridge
Wait for `FSASuperApp.ready()` before calling bridge methods (outside the SuperApp in a desktop browser, the SDK automatically falls back to an in-memory dev mock after 1.5s):
```ts
import FSASuperApp, {
  CapabilityError,
  CapabilityUnsupportedError,
} from '@fsasuperapp/miniapp-web-sdk';

await FSASuperApp.ready();
```

### 5.3 Use SuperApp Auth
```ts
const { accessToken, expiresIn, tokenType } = await FSASuperApp.getAuthToken();
const profile = await FSASuperApp.getUserProfile();
// profile: { id, displayName, email, phoneNumber?, avatarUrl? }
```
Send `accessToken` to your web backend and verify it against `https://app.fintechcenterfsa.com/api/auth/jwks` (`aud == <your appId>`).

### 5.4 Use Capabilities & Host Callbacks
```ts
if (await FSASuperApp.canIUse('scan_qr_code')) {
  try {
    const qr = await FSASuperApp.scanQRCode();
    console.log(qr.value);
  } catch (err) {
    if (err instanceof CapabilityUnsupportedError) {
      // Not approved or unsupported on this host version
    } else if (err instanceof CapabilityError) {
      // Denied or failed (err.code, err.message)
    }
  }
}

// Other typed helpers:
// FSASuperApp.getLocation({ accuracy: 'high' })
// FSASuperApp.takePhoto() / FSASuperApp.pickPhoto()
// FSASuperApp.authenticateBiometric('Confirm action')
// FSASuperApp.readNfc()
// FSASuperApp.getSecureStorage(key) / setSecureStorage(key, val) / removeSecureStorage(key)

// Host callbacks:
await FSASuperApp.showToast('Submitted successfully', 'short');
await FSASuperApp.close(); // Closes WebView and returns to SuperApp
```

### 5.5 Domain Verification & Hosting
- Serve your WebView app over **HTTPS** (HTTP is rejected in production).
- **Domain Verification:** In Backoffice (**Settings → Developer Tokens → Domain Pre-Verification**, or on the MiniApp detail page), generate your domain verification token and publish it on your domain before submitting for review.

---

## 6. Method 3: Native SDK (`NATIVE_SDK`)

### 6.1 Android (`.aar` via Maven)
1. **Configure Maven repository** in `build.gradle.kts`:
   ```kotlin
   repositories {
       maven { url = uri("https://app.fintechcenterfsa.com/nexus/repository/maven-sdk-hosted") }
   }
   dependencies {
       implementation("com.fsasuperapp:miniapp-native-sdk:1.0.0")
   }
   ```
2. **Implement `FSAMiniAppNativeEntry` on a Kotlin `object`** (not a `class`):
   ```kotlin
   package com.example.myminiapp

   import android.app.Activity
   import com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry

   object MyMiniAppSDK : FSAMiniAppNativeEntry {
       override fun initialize(userId: String, jwtToken: String) {
           // Store short-lived jwtToken; verify on your backend via /api/auth/jwks
       }

       override fun present(activity: Activity, onClose: () -> Unit) {
           // Launch your Activity; invoke onClose() exactly once when finished/dismissed
       }
   }
   ```
3. In Backoffice, register `androidPackageName` (`com.example.myminiapp`) and `androidObjectName` (`MyMiniAppSDK`), then upload the `.aar` in **SDK Artifacts**.

### 6.2 iOS (`.xcframework` + `.podspec` via CocoaPods)
1. **Configure CocoaPods** in your `Podfile` with source `https://app.fintechcenterfsa.com/nexus/repository/cocoapods-specs` and add:
   ```ruby
   pod 'FSASuperAppMiniAppNativeSDK', '~> 1.0.0'
   ```
2. **Implement `FSAMiniAppNativeProtocol` on an `NSObject` subclass** (must be a `class`, not a `struct` or `enum`):
   ```swift
   import UIKit
   import FSASuperAppMiniAppNativeSDK

   public final class MyMiniAppSDK: NSObject, FSAMiniAppNativeProtocol {
       @objc public static func initialize(userId: String, jwtToken: String) {
           // Store short-lived jwtToken; verify on your backend via /api/auth/jwks
       }

       @objc public static func present(
           from presenter: UIViewController,
           completion: @escaping () -> Void
       ) {
           // Present your ViewController; call completion() exactly once when dismissed
       }
   }
   ```
3. In Backoffice, register your framework module name and class name (`MyMiniAppSDK`), then upload the `.xcframework` / `.podspec` in **SDK Artifacts**.

### 6.3 Host Native Compatibility Requirements (`NATIVE_SDK`)
- **Android SDK & Toolchain:** Target `minSdkVersion >= 21` (compatible with SuperApp Android host), avoid conflicting duplicate `.so` libraries, and ensure Maven transitive dependencies do not clash with the host Gradle build.
- **iOS XCFramework:** Provide valid device/simulator slices compatible with the SuperApp iOS deployment target (no bitcode).
- **OS Manifest & Privacy Keys (CI Gate 1):** Every `<uses-permission>` in your `.aar` `AndroidManifest.xml` and privacy usage description in `Info.plist` must match the capabilities declared and approved in Backoffice.

---

## 7. Method 4: Deep Link (`DEEP_LINK`)

### 7.1 Get & Configure the SDK
Add `.npmrc` (same as WebView in Section 5.1) and install:
```bash
npm install @fsasuperapp/miniapp-deeplink-sdk@^1.0.0
```

### 7.2 Parse Launch Intent & Send Return Callback
When the SuperApp opens your app via `yourscheme://fsa-superapp/open?appId=...&token=...&userId=...&callbackUrl=...`:
```ts
import {
  parseLaunchUri,
  isValidSuperAppIntent,
  returnToSuperApp,
} from '@fsasuperapp/miniapp-deeplink-sdk';

const launch = parseLaunchUri(incomingUrl);
if (isValidSuperAppIntent(launch)) {
  // Verify launch.token on your backend against /api/auth/jwks
}

// When your flow finishes, return to the SuperApp:
returnToSuperApp(
  {
    appId: launch.appId,
    status: 'completed', // or 'cancelled' / 'failed'
    transactionId: 'TX_12345',
    data: { reference: 'OK' },
  },
  launch.callbackUrl, // defaults to 'fsasuperapp://miniapp/callback'
);
```

### 7.3 Backoffice Registration Requirements
- Register a custom `urlScheme` (cannot collide with `http`, `https`, `file`, `javascript`, `data`, `about`, `vbscript`, `intent`).
- Provide HTTPS `playStoreUrl` and `appStoreUrl` fallbacks for users who do not have the app installed.

## 8. Backoffice Registration, Validation & Release Flow

1. **Create MiniApp:** Enter `appId`, `name`, `targetAudience` (`PUBLIC`, `ALL_FSA_STAFF`, or `ORGANIZATION_ONLY`), `integrationMethod`, and Legal URLs (Terms of Service & Privacy Policy).
2. **Declare Capabilities:** Add only the capabilities your MiniApp calls. Undeclared capabilities are blocked at runtime (`CAPABILITY_NOT_APPROVED`) and during CI Gate 1.
3. **Attach Source / Artifact:**
   - **Git:** Repository URL, pinned **tag/commit** (recommended over mutable branches), and SSH deploy key or read-only PAT (for private repos).
   - **Artifact:** `.zip` archive containing `pubspec.yaml` and `lib/` (for `FLUTTER_PACKAGE`) or `.aar` / `.xcframework` (for `NATIVE_SDK`).
4. **Submit (`DRAFT` → `SUBMITTED`):**
   - **CI Gate 1** runs automated security, dependency, and capability checks (`IN_REVIEW` on pass, `CHANGES_REQUESTED` on fail).
   - **Common CI Gate 1 rejection reasons:** missing `lib/<package_name>.dart`, hardcoded API keys/secrets, undeclared OS permissions in `AndroidManifest.xml` / `Info.plist`, or forbidden URL schemes.
   - **Super Admin Approval** (`APPROVED`) → **Stage 1 Test Build** (`TESTING` → `TEST_PASSED`) → **Activate** (`LIVE`).
5. **Post-Launch Updates (`pendingRevision`):**
   - Editing a `LIVE` MiniApp writes changes to an isolated `pendingRevision`—production users stay on the `ACTIVE` version until the revision passes CI Gate 1, Stage 1 QA, and **Publish Revision**.
