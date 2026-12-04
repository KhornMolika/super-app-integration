# Environment Variables & Network Ports Matrix

> Authoritative reference of environment variables (from `.env.example` files) and service ports across `superapp_backend`, `superapp_backoffice`, `super-app`, and supporting infrastructure.

---

## 1. Service Ports & Network Boundaries

| Component | Default Port | Protocol | Exposed To | Notes |
|---|---|---|---|---|
| **Next.js Backoffice** | `3002` | HTTP/HTTPS | Staff / Partner Browsers | Reverse-proxied over TLS in staging/prod |
| **NestJS Backend API** | `3000` | HTTP/HTTPS + WS | Backoffice, Mobile App, Jenkins | REST `/api/*` + WebSocket notifications |
| **PostgreSQL (`dps_db`)** | `5432` | TCP | Backend only (internal) | Never expose publicly |
| **Redis** | `6379` | TCP | Backend only (internal) | Rate limiting, OTP/session & cache |
| **MinIO Object Storage** | `9000` (API) / `9001` (Console) | HTTP/HTTPS | Backend, Backoffice asset proxy | Bucket: `superapp-storage` |
| **Sonatype Nexus 3** | `8081` | HTTP/HTTPS | Backend, Jenkins, Developers | `apk-*`, `pub-hosted`, `maven-sdk-hosted`, `cocoapods-specs` |
| **Jenkins CI/CD** | `8085` | HTTP/HTTPS | Backend, Admins (VPN) | Triggers Gate 1 & Stage 1/2 builds |
| **Self-Hosted GitLab** | `443` | HTTPS / SSH-443 | Backend, Jenkins | `git.fintechcenterfsa.com` |

---

## 2. Backend Environment Variables (`superapp_backend/.env`)

| Group | Variables | Purpose / Example |
|---|---|---|
| **App & Server** | `PORT`, `NODE_ENV`, `ENVIRONMENT`, `BACKOFFICE_BASE_URL`, `AUTO_DETECT_LAN_IP` | `3000`, `development`/`production`, `DEV`/`PROD` |
| **Database** | `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `DB_SYNC` | PostgreSQL connection (`dps_db`, `DB_SYNC=false` in prod) |
| **Auth & Crypto** | `JWT_SECRET`, `JWT_KEY_ID`, `JWT_ISSUER`, `JWT_PRIVATE_KEY`, `BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS`, `BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS`, `CREDENTIAL_ENCRYPTION_KEY` | RSA/HMAC signing, JWKS, AES credential encryption |
| **Email & Alerts** | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TELEGRAM_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Transactional emails & Telegram build/review alerts |
| **Sonatype Nexus** | `NEXUS_BASE_URL`, `NEXUS_INTERNAL_URL`, `NEXUS_ADMIN_USER`, `NEXUS_ADMIN_PASSWORD`, `NEXUS_PUB_HOSTED_URL`, `NEXUS_PUB_GROUP_URL`, `NEXUS_NPM_SDK_REPO`, `NEXUS_MAVEN_SDK_REPO`, `NEXUS_COCOAPODS_SPECS_REPO`, `NEXUS_RAW_SDK_REPO`, `SUPER_APP_PUB_URL` | Private Pub, NPM, Maven, CocoaPods & APK repos |
| **MinIO Storage** | `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET_NAME`, `MINIO_PUBLIC_URL` | MiniApp logos, archives & asset storage (`superapp-storage`) |
| **Jenkins & Callbacks** | `JENKINS_URL`, `JENKINS_USER`, `JENKINS_API_TOKEN`, `CALLBACK_BASE_URL`, `JENKINS_NEXUS_URL`, `RELEASE_CALLBACK_TOKEN`, `JENKINS_GIT_CREDENTIALS_ID`, `JENKINS_USE_SCM` | CI triggers & authenticated webhook callbacks |
| **GitLab Integration** | `GIT_PROVIDER`, `GITLAB_BASE_URL`, `MOBILE_GIT_REPO_URL`, `MOBILE_GIT_BRANCH`, `MOBILE_GIT_TOKEN`, `BACKEND_GIT_REPO_URL`, `BACKEND_GIT_BRANCH`, `BACKEND_GIT_TOKEN` | Startup capability sync (`MOBILE_GIT_BRANCH`: `development` or `main`) & codegen MRs |
| **Sandbox Preview** | `SUPERAPP_SANDBOX_BASE_HREF`, `SUPERAPP_SANDBOX_URL` | `/superapp-sandbox/` & `/superapp-sandbox/index.html` |

---

## 3. Backoffice Environment Variables (`superapp_backoffice/.env`)

| Group | Variables | Purpose |
|---|---|---|
| **Runtime & URLs** | `PORT`, `NODE_ENV`, `NEXT_PUBLIC_ENVIRONMENT`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_BACKOFFICE_URL`, `BACKEND_API_URL`, `NEXT_PUBLIC_API_URL`, `BACKEND_INTERNAL_SECRET`, `NEXT_PUBLIC_SOCKET_URL` | Backoffice server (`3002`), API proxy & WebSocket URL |
| **Nexus & Jenkins** | `NEXT_PUBLIC_NEXUS_URL`, `NEXT_PUBLIC_NEXUS_PUB_GROUP_URL`, `NEXUS_BASE_URL`, `NEXUS_ADMIN_USER`, `NEXUS_ADMIN_PASSWORD`, `NEXT_PUBLIC_JENKINS_URL` | Artifact proxy & build status links |
| **Preview & Org** | `NEXT_PUBLIC_MOBILE_GIT_REPO_URL`, `NEXT_PUBLIC_SUPERAPP_SANDBOX_URL`, `NEXT_PUBLIC_PREVIEW_ENABLED`, `NEXT_PUBLIC_PREVIEW_ALLOW_LOCALHOST`, `NEXT_PUBLIC_PREVIEW_REQUIRE_HTTPS`, `NEXT_PUBLIC_PREVIEW_SESSION_TIMEOUT`, `NEXT_PUBLIC_PLATFORM_OWNER_ORG_CODE` | Live sandbox preview & platform org code (`FTC`) |

---

## 4. Mobile & Build Environment (`super-app/.env`)

- **API & Storage:** `API_BASE_URL`, `MINIO_*`, `NEXUS_*`, `SDK_PACKAGES_DIR`
- **Signing & Firebase:** `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `FIREBASE_APP_ID`, `GOOGLE_APPLICATION_CREDENTIALS`
