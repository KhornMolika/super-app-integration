# QA WebView mini app

A static site for testing the WebView integration: two versions (`/v1/`, `/v2/`) and buttons that call every Super App bridge feature (`window.FSASuperApp`): profile, sign-in token, location, QR scan, photo, biometrics, secure storage, close.

Each tester deploys their own copy, because domain verification is tied to one App ID and one token.

## 1. Deploy

Any HTTPS static host works. Two that need no server:

- **Vercel:** `npx vercel deploy --prod` inside this folder (or import the folder in the Vercel dashboard). You get `https://<name>.vercel.app`.
- **GitHub Pages:** push this folder to a repository, Settings, Pages, deploy from the branch. Keep the `.nojekyll` file so `/.well-known/` is served.

## 2. Verify the domain

1. In the Back Office, Register mini app. Step 1 gives the **App ID**; the Integration step shows the **verification token**.
2. Put them in this folder, in one of two ways:
   - Meta tag: replace `REPLACE_WITH_VERIFICATION_TOKEN` in `index.html`, `v1/index.html` and `v2/index.html`.
   - Association file: fill `appId`, `verificationToken` and `allowedDomains` in `.well-known/superapp-miniapp-association.json`.
3. Deploy again, then press Verify in the wizard.

## 3. Register, update, roll back

| Step | Production URL | On the phone |
| --- | --- | --- |
| Register | `https://<your-site>/v1/` | Blue "Version 1" badge |
| Update environment | `https://<your-site>/v2/` (verify again if asked) | Green "Version 2" badge once published |
| Roll back | Back to the first version | Blue "Version 1" badge again |

Outside the Super App the page says "Not inside the Super App"; the buttons work only from the mini app tile.
