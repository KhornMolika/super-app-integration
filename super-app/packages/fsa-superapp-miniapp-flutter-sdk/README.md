# fsa_superapp_miniapp_flutter_sdk

Official Flutter & Dart MiniApp SDK for **FSA SuperApp**.

MiniApps run inside the native Flutter SuperApp host shell without crashing the host process. This package provides the base `MiniAppWidget`, sign-in, device features (capabilities) with `canIUse` and typed calls, and the `FSAMiniAppSandboxRunner` for local testing with hot reload. The capability calls and error codes come from the Mini App Contract, the same one the Web SDK uses.

---

## Installation (Option B: Authenticated Pub Gateway)

### 1. Register Token Once in Terminal
```bash
dart pub token add https://app.fintechcenterfsa.com/pub
# Enter secret token: <YOUR_BACKOFFICE_DEVELOPER_TOKEN>
```

### 2. Configure `pubspec.yaml`
```yaml
dependencies:
  flutter:
    sdk: flutter
  fsa_superapp_miniapp_flutter_sdk:
    hosted:
      name: fsa_superapp_miniapp_flutter_sdk
      url: https://app.fintechcenterfsa.com/pub
    version: ^2.0.0
```

### 3. Fetch Packages
```bash
flutter pub get
```

---

## Developing Your MiniApp

Mini apps **must not** define `void main() => runApp()`. Build a widget; inside the Super App
(and in the sandbox runner) `FSASuperApp.of(context)` gives you the Super App:

```dart
import 'package:flutter/material.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart';

class MerchantMiniApp extends MiniAppWidget {
  const MerchantMiniApp({super.key});

  @override
  Widget buildMiniApp(BuildContext context, MiniAppContext appCtx) {
    return Scaffold(
      appBar: FSASuperAppBar(title: 'Merchant', appCtx: appCtx),
      body: Center(
        child: ElevatedButton.icon(
          icon: const Icon(Icons.qr_code_scanner),
          label: const Text('Scan QR Code'),
          onPressed: () => _scan(context, appCtx),
        ),
      ),
    );
  }

  Future<void> _scan(BuildContext context, MiniAppContext appCtx) async {
    final caps = appCtx.capabilities;
    // Only offered when the Super App has it AND your app was approved for it
    if (!await caps.canIUse(CapabilityKeys.scanQRCode)) return;
    try {
      final result = await caps.scanQRCode();
      debugPrint('Scanned ${result.format}: ${result.value}');
    } on CapabilityException catch (e) {
      if (e.code == CapabilityErrorCodes.cancelled) return; // the user closed the scanner
      debugPrint('Scan failed: ${e.code} ${e.message}');
    }
  }
}
```

### Device features (capabilities)

Ask for each capability you need when you register the app in the Backoffice; the Super App
refuses the others (`CAPABILITY_NOT_APPROVED`).

| Call | Key | Returns |
|---|---|---|
| `getLocation(accuracy:, timeoutMs:)` | `get_location` | `GetLocationResult` |
| `scanQRCode()` | `scan_qr_code` | `ScanQrCodeResult` (`value`, `format`) |
| `takePhoto(maxWidth:, quality:)` | `take_photo` | `PhotoResult` (`base64`, `mimeType`...) |
| `pickPhoto(maxWidth:, quality:)` | `photo_library` | `PhotoResult` |
| `authenticateBiometric(reason:)` | `biometric_auth` | `BiometricAuthResult` |
| `readNfc(timeoutMs:, message:)` | `nfc` | `NfcResult` |
| `getSecureStorage(key)` / `setSecureStorage` / `removeSecureStorage` | `secure_storage` | value |
| `requestCapability(key, params)` | any | raw data |

Failures throw `CapabilityException` with `code` from `CapabilityErrorCodes`
(`CapabilityUnsupportedException` for `CAPABILITY_UNSUPPORTED` and `CAPABILITY_NOT_APPROVED`).

Do not import device plugins (camera, location...) yourself: use the calls above, so the user
sees one permission prompt from the Super App and your approval is respected.

### Sign-in

```dart
final token = await appCtx.auth.getAccessToken(); // only your app accepts it; about 10 minutes
final user = await appCtx.auth.getCurrentUser();
```

Send the token to your server and verify it against the Super App JWKS (check `aud` = your app id).

---

## Local Development & Hot Reload (Sandbox Runner)

Run your mini app on its own with a pretend Super App. It uses the same keys and error codes
and answers with sample results:

```dart
// example/lib/main.dart
import 'package:flutter/material.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart';
import 'package:merchant_miniapp/merchant_miniapp.dart';

void main() {
  runApp(
    const FSAMiniAppSandboxRunner(
      miniApp: MerchantMiniApp(),
      // Leave a capability out to test your "not available" path:
      // mockCapabilities: [CapabilityKeys.getLocation],
    ),
  );
}
```

---

## License

MIT © FinTech Center FSA. All rights reserved.
