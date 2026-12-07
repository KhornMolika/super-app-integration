# Standalone App to MiniApp Migration Guide

> **Document Version:** `1.0`  
> Step-by-step checklist for teams converting an **existing standalone app** (Flutter, Web, or Native) into an **FSA SuperApp MiniApp**.  
> For general registration and SDK installation, see [MINIAPP_INTEGRATION_GUIDE.md](./MINIAPP_INTEGRATION_GUIDE.md).

---

## 1. Standalone Flutter App → `FLUTTER_PACKAGE`

A standalone Flutter app cannot be imported directly because it only has `lib/main.dart` and calls `runApp()`. Follow these 6 steps to make it MiniApp-ready:

### Step 1: Create `lib/<package_name>.dart`
Check `name:` in `pubspec.yaml` (e.g., `public_service_compendium_app`). Create `lib/public_service_compendium_app.dart` and export your root widget—**do not** export `main.dart`:

```dart
library public_service_compendium_app;

export 'src/app.dart'; // file containing your root widget

// Optional: alias your root widget if you want Entry Widget Class = MiniAppEntry
// typedef MiniAppEntry = PublicServiceCompendiumAppEntry;
```

> **Note:** Backoffice auto-detects any public `StatelessWidget` / `StatefulWidget` exported from `lib/<package_name>.dart`. You can either add `typedef MiniAppEntry = YourWidget;` or select `YourWidget` in the **Entry Widget Class** field.

### Step 2: Keep `lib/main.dart` for Standalone Dev Only
Leave `void main() => runApp(...)` in `lib/main.dart` so your team can still run and test the app standalone (you can wrap your entry widget in `FSAMiniAppSandboxRunner` to simulate SuperApp auth and capabilities locally). Inside the SuperApp, `main()` is **never executed**.

### Step 3: Make the Root Widget Host-Safe
- **Add `onExit` callback:** Accept `{VoidCallback? onExit}` on your entry widget and wire your top-level Back/Close action to `onExit?.call()` so users return cleanly to the SuperApp.
- **Avoid a second root `MaterialApp`:** A nested `MaterialApp` can hijack the host SuperApp's theme, routes, and Android back button. Use a `Scaffold` or a nested `Navigator` inside your entry widget instead.
- **Move `main()` initialization into the widget:** Anything currently initialized in `main()` (e.g., `ProviderScope`, `MultiProvider`, `BlocProvider`, `GetIt` registration, localization delegates) must be initialized inside your entry widget's `initState()` or `build()`.

### Step 4: Fix Asset Paths
In a standalone app, `Image.asset('assets/logo.png')` works. Inside a Dart package, it looks in the **SuperApp's** asset bundle and fails unless you pass `package:`:

```dart
Image.asset(
  'assets/logo.png',
  package: 'public_service_compendium_app',
)
```

### Step 5: Replace Standalone Login with SuperApp Auth (if applicable)
If your app is for FSA staff or SuperApp users, replace the standalone login screen with the token/user context provided by `fsa_superapp_miniapp_flutter_sdk` (`^1.0.0`).

### Step 6: Optimize Package Size
When bundled as `FLUTTER_PACKAGE`, `android/`, `ios/`, `web/`, and `test/` are ignored, and shared Dart dependencies are deduplicated—**but `assets/` and heavy native plugins add 1:1 to the SuperApp binary**:
- **Offload large PDFs, documents, and media** from `assets/` to MinIO/CDN and fetch/cache them on demand.
- **Convert PNG/JPG images to WebP** and remove unused fonts/locales.
- If the app is mostly static documents/forms and very asset-heavy, consider hosting it as a **`WEBVIEW`** MiniApp instead (0 MB added to the SuperApp APK/IPA).

---

## 2. Standalone Web App → `WEBVIEW`

1. **Host on HTTPS:** Ensure your web app is served over HTTPS with a valid TLS certificate.
2. **Integrate `@fsasuperapp/miniapp-web-sdk` (`^1.1.0`):** Use the SDK bridge for device capabilities and navigation.
3. **Replace Standalone Login with SuperApp Auth (if applicable):** Call `await FSASuperApp.getAuthToken()` in `@fsasuperapp/miniapp-web-sdk` and verify the JWT on your backend against `https://app.fintechcenterfsa.com/api/auth/jwks` (`aud == <your appId>`) instead of prompting for a separate login.
4. **Domain Verification & Mobile Viewport:** Verify your domain in Backoffice, and test responsive layout, safe-area insets, and file download/upload flows inside mobile WebView.

---

## 3. Standalone Native App → `DEEP_LINK` vs `NATIVE_SDK`

- **Use `DEEP_LINK`** (Recommended for existing standalone native apps): Keep your app on Google Play / App Store, register a custom `urlScheme` + store fallback URLs, and use `@fsasuperapp/miniapp-deeplink-sdk` (`^1.0.0`) for handoff/return callbacks.
- **Use `NATIVE_SDK`** only if you have a **native Kotlin/Java or Swift/Obj-C library** to embed directly inside the SuperApp (`.aar` + `.xcframework`).
  > **Warning:** Do **not** compile an existing Flutter app into a `NATIVE_SDK` `.aar`/`.xcframework` via Flutter Add-to-App—it duplicates the Flutter engine/runtime, inflates binary size, and drops `superapp-web` support. Use `FLUTTER_PACKAGE` instead.

---

## 4. Pre-Submission Checklist

### General (All Tiers)
- [ ] `appId`, `targetAudience` (`PUBLIC` / `ALL_FSA_STAFF` / `ORGANIZATION_ONLY`), support email, and **Terms of Service & Privacy Policy** URLs are configured in Backoffice.
- [ ] All used capabilities (`take_photo`, `photo_library`, `get_location`, `scan_qr_code`, `biometric_auth`, `nfc`, `secure_storage`) are declared in Backoffice.
- [ ] No hardcoded secrets, API keys, or private tokens in source code (checked by CI Gate 1).
- [ ] If your MiniApp has a backend using SuperApp auth, it verifies the RS256 JWT via `https://app.fintechcenterfsa.com/api/auth/jwks` (`aud == <your appId>`, `iss`, `exp`).

### Flutter Package (`FLUTTER_PACKAGE`)
- [ ] `pubspec.yaml` `name` is valid snake_case (`^[a-z_][a-z0-9_]{0,63}$`) and does not collide with host/reserved package names (`mobile_super_app`, `fsa_superapp_miniapp_flutter_sdk`, etc.).
- [ ] `environment.sdk` includes the SuperApp host Dart SDK (`>=3.0.0 <4.0.0` or `^3.12.0`).
- [ ] Shared `dependencies` in `pubspec.yaml` match compatible SuperApp host versions (e.g., `share_plus: ^13.3.1`, `go_router: ^18.0.1`, `dio: ^5.11.1`, `flutter_riverpod: ^3.4.3`) — incompatible major versions are rejected on upload.
- [ ] `flutter analyze` passes with zero errors and no unresolved/vulnerable dependencies in `pubspec.lock`.
- [ ] `lib/<package_name>.dart` exists and exports the entry widget (not `main.dart`).
- [ ] Entry widget accepts `{VoidCallback? onExit}` (or calls `navigation.close()`), avoids a second root `MaterialApp`, and initializes providers/DI inside the widget instead of `main()`.
- [ ] All `Image.asset` / `AssetImage` calls specify `package: '<package_name>'`, and heavy static assets (PDFs/media) are offloaded to CDN/storage.

### WebView / Native / Deep Link
- [ ] **`WEBVIEW`:** Served over HTTPS, domain verified in Backoffice, and calls `FSASuperApp.ready()` / `FSASuperApp.close()`.
- [ ] **`NATIVE_SDK`:** Android `object : FSAMiniAppNativeEntry` (`minSdk >= 21`, no conflicting `.so` / Maven clashes) and iOS `NSObject` class `: FSAMiniAppNativeProtocol` invoke `onClose()` / `completion()` once on exit; all `.aar` `AndroidManifest.xml` / `Info.plist` permissions match declared Backoffice capabilities.
- [ ] **`DEEP_LINK`:** Valid custom `urlScheme` (no `http`/`https`/`intent` collisions) and HTTPS `playStoreUrl` / `appStoreUrl` fallbacks configured.
