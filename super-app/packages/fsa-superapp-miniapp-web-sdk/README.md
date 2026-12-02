# @fsasuperapp/miniapp-web-sdk

Official JavaScript and TypeScript Host Bridge SDK for **FSA SuperApp** WebView MiniApps.

MiniApps operate inside a strictly sandboxed WebView container within the SuperApp mobile shell. The `@fsasuperapp/miniapp-web-sdk` package provides asynchronous JS-to-Native bridge bindings, session authentication, capability introspection (`canIUse`), and safe runtime rejection handling.

---

## Installation

### 1. Configure `.npmrc` in your project root
```ini
@fsasuperapp:registry=https://app.fintechcenterfsa.com/api/sdk/
//app.fintechcenterfsa.com/api/sdk/:_authToken="<YOUR_BACKOFFICE_TOKEN>"
```

### 2. Install the package
```bash
# Using pnpm
pnpm add @fsasuperapp/miniapp-web-sdk

# Using npm
npm install @fsasuperapp/miniapp-web-sdk

# Using yarn
yarn add @fsasuperapp/miniapp-web-sdk
```

---

## Quick Start

### 1. Initialize & Access Host Authentication

```typescript
import FSASuperApp from '@fsasuperapp/miniapp-web-sdk';

async function init() {
  // Read host session token
  const auth = await FSASuperApp.getAuthToken();
  console.log('Access token:', auth.accessToken);

  // Read authenticated user profile
  const profile = await FSASuperApp.getUserProfile();
  console.log('User:', profile.displayName, profile.email);
}
```

---

## Capability Introspection Contract (`canIUse`)

Before rendering any hardware button or invoking device APIs, MiniApps **must** check if the host mobile shell supports that capability using `canIUse()`.

```typescript
import FSASuperApp, { CapabilityUnsupportedError } from '@fsasuperapp/miniapp-web-sdk';

async function handleCheckout(amount: number) {
  // 1. Check if the current host shell supports biometric authentication
  const hasBiometrics = await FSASuperApp.canIUse('biometric_auth');

  if (hasBiometrics) {
    try {
      const result = await FSASuperApp.authenticateBiometric(
        `Authorize payment of $${amount}`,
      );
      if (result.authenticated) {
        return completeTransaction();
      }
    } catch (err) {
      if (err instanceof CapabilityUnsupportedError) {
        console.warn('Biometrics unsupported, falling back to PIN...');
        return renderPinKeypad();
      }
      throw err;
    }
  } else {
    // 2. MiniApp Developer Responsibility: Business Fallback UI
    console.info('Biometrics not available on this shell version. Using PIN.');
    return renderPinKeypad();
  }
}
```

---

## Core API Reference

### Authentication & Lifecycle
* `FSASuperApp.getAuthToken(): Promise<AuthTokenResult>`: a token only your mini app accepts (about 10 minutes). Verify it on your server against the Super App JWKS (check `aud` = your app id).
* `FSASuperApp.getUserProfile(): Promise<UserProfileResult>`: the signed-in user, as named in that token.
* `FSASuperApp.close(): void`: closes the mini app and returns to the Super App.

### Capabilities (device features)

Inputs, outputs and error codes come from the Mini App Contract (`capabilities.generated.ts`),
the same contract the Flutter SDK uses. Ask for each capability when you register the app in
the Backoffice; the Super App refuses the others.

| Call | Key | Returns |
|---|---|---|
| `canIUse(key)` | | `boolean`: in this Super App AND approved for your app |
| `getLocation({ accuracy?, timeoutMs? })` | `get_location` | `{ latitude, longitude, accuracy, altitude, timestamp }` |
| `scanQRCode()` | `scan_qr_code` | `{ value, format }` |
| `takePhoto({ maxWidth?, quality? })` | `take_photo` | `{ name, mimeType, size, base64 }` |
| `pickPhoto({ maxWidth?, quality? })` | `photo_library` | same as `takePhoto` |
| `authenticateBiometric(reason?)` | `biometric_auth` | `{ authenticated: true }` (a refusal throws) |
| `readNfc({ timeoutMs?, message? })` | `nfc` | `{ tag }` |
| `getSecureStorage(key)` / `setSecureStorage(key, value)` / `removeSecureStorage(key)` | `secure_storage` | value |
| `requestCapability(key, params)` | any | typed for contract keys |
| `showToast(message)` | | |

`requestPayment` is not in the contract yet: the Super App answers `CAPABILITY_UNSUPPORTED`.

---

## Errors

Every failed call throws `CapabilityError` with a `code` from `CapabilityErrorCode`;
`CapabilityUnsupportedError` (a `CapabilityError`) is used for `CAPABILITY_UNSUPPORTED` and
`CAPABILITY_NOT_APPROVED`.

| Code | Meaning |
|---|---|
| `CAPABILITY_UNSUPPORTED` | This Super App version has no handler for it |
| `CAPABILITY_NOT_APPROVED` | Your app was not approved for it in the Backoffice |
| `PERMISSION_DENIED` | The user or the OS refused the device permission |
| `CANCELLED` | The user closed the scanner, prompt or picker |
| `CAPABILITY_UNAVAILABLE` | The device cannot do it now (location off, no NFC) |
| `INVALID_PARAMS` | Bad or missing parameters |
| `CAPABILITY_ERROR` | Anything else |

```typescript
import FSASuperApp, { CapabilityError, CapabilityErrorCode } from '@fsasuperapp/miniapp-web-sdk';

try {
  const { value } = await FSASuperApp.scanQRCode();
} catch (err) {
  if (err instanceof CapabilityError && err.code === CapabilityErrorCode.cancelled) return;
  throw err;
}
```

Outside the Super App (a desktop browser), the SDK answers with sample results after 1.5 seconds,
so you can build your UI without a phone.

---

## License

MIT © FinTech Center FSA
