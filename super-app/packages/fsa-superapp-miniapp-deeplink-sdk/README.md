# @fsasuperapp/miniapp-deeplink-sdk

Official Deep Link Handoff and Return Callback SDK for **FSA SuperApp** external partner apps.

For standalone mobile apps (e.g. Bakong, ABA, Wing, Grab) integrating into the SuperApp marketplace via custom OS URL schemes (`app://`) or Universal / App Links (`https://`).

---

## Installation

```bash
# Using pnpm
pnpm add @fsasuperapp/miniapp-deeplink-sdk

# Using npm
npm install @fsasuperapp/miniapp-deeplink-sdk
```

---

## 1. Handling Incoming Launch from SuperApp

When the SuperApp user taps your app in the catalog, the SuperApp launches your app intent with query parameters:

```typescript
import { parseLaunchUri, isValidSuperAppIntent } from '@fsasuperapp/miniapp-deeplink-sdk';

// On incoming app link / URL scheme event:
const launchParams = parseLaunchUri(window.location.href);

if (isValidSuperAppIntent(launchParams)) {
  console.log('Launched by FSA SuperApp for App:', launchParams.appId);
  console.log('User ID:', launchParams.userId);
  console.log('SSO Token:', launchParams.token);
  console.log('Action requested:', launchParams.action);
}
```

---

## 2. Returning User Back to SuperApp

When the user finishes payment, verification, or checkout in your external app, return them back to the SuperApp shell:

```typescript
import { returnToSuperApp } from '@fsasuperapp/miniapp-deeplink-sdk';

// Upon transaction completion:
returnToSuperApp({
  appId: 'merchant_demo',
  status: 'completed',
  transactionId: 'TX_99887766',
  data: {
    amount: 25.50,
    currency: 'USD',
  },
});
```

This triggers the standardized return URL:
```
fsasuperapp://miniapp/callback?appId=merchant_demo&status=completed&transactionId=TX_99887766&data=%7B...%7D
```

---

## License

MIT © FinTech Center FSA. All rights reserved.
