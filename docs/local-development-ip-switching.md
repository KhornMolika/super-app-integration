# Local Development IP Switching

This machine moves between networks (for example office `192.168.10.28` and home `192.168.1.6`). The app reads these addresses from ignored local environment files; they are not hardcoded in application code.

## Quick switch (auto-detect)

On a new network, run from the repo root (`superapp-poc/`):

```powershell
.\scripts\sync-local-ip.ps1
```

The script detects the active LAN IPv4 on the default-route interface and:
- updates ignored `superapp_backend/.env` and `.env.development` (`MOBILE_API_BASE_URL`, `SUPER_APP_PUB_URL`, local release HTTP opt-in)
- updates `local-tls/.env` (`PUB_PROXY_UPSTREAM_HOST=<IP>:8081`)
- checks the local TLS certificate SAN, updates `san.ext`, and re-signs `server.crt` with the local dev CA when the IP is new
- starts/restarts the local HTTPS pub proxy on port `8443`
- reloads a running Nest watch backend so it reads the new env values

Useful flags: `-DryRun`, `-IpAddress <LAN_IP>` (multiple adapters/VPN), `-SkipProxyRestart`, `-SkipCertificateCheck`, `-Force`.

Production already uses a stable HTTPS endpoint (`superapp_backend/.env.production`: `MOBILE_API_BASE_URL=https://app.fintechcenterfsa.com/api`). The script never edits `.env.production` and preserves existing stable remote HTTPS URLs unless `-Force` is passed.

After a LAN IP change, trigger a new official release build using the next release version (the APK bakes `API_BASE_URL` at build time), then install the new APK.

## Current local network values

| Setting | Office (current) | Previous home |
|---|---|---|
| Host LAN IP | `192.168.10.28` | `192.168.1.6` |
| Public pub gateway (`SUPER_APP_PUB_URL`) | `https://192.168.10.28:8443/repository/pub-group` | `https://192.168.1.6:8443/repository/pub-group` |
| Mobile API base (`MOBILE_API_BASE_URL`) | `http://192.168.10.28:3000` | `http://192.168.1.6:3000` |
| HTTPS pub proxy | `0.0.0.0:8443` | `0.0.0.0:8443` |
| Backend API | `0.0.0.0:3000` | `0.0.0.0:3000` |

Confirm the current Wi-Fi address first:

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object InterfaceAlias, IPAddress, PrefixLength
```

## Files to update when the IP changes

### 1. Backend environment (ignored, do not commit)

Update both files in `superapp-poc/superapp_backend/`:

- `.env`
- `.env.development`

Replace the old IP in:

```env
SUPER_APP_PUB_URL=https://<NEW_IP>:8443/repository/pub-group
MOBILE_API_BASE_URL=http://<NEW_IP>:3000
```

`SUPER_APP_PUB_URL` must remain HTTPS. Production must never use the local insecure-gateway setting.

### 2. Local HTTPS pub proxy configuration (outside the repo)

Location:

```text
C:\Users\LEGION\AppData\Local\Temp\opencode\local-tls\
```

Edit `.env`:

```env
PUB_PROXY_PORT=8443
PUB_PROXY_UPSTREAM_HOST=<NEW_IP>:8081
```

Why this upstream Host value exists: the Flutter build reaches Nexus through the proxy on port `8443`, and the proxy presents the LAN host to Nexus (`<NEW_IP>:8081`). Nexus can generate artifact URLs from that Host header. The proxy listens on all interfaces (`0.0.0.0`) and forwards to local Nexus at `127.0.0.1:8081`.

The proxy also needs the existing server certificate and key in the same folder:

- `server.crt`
- `server.key`
- `ca.crt`

## Certificate notes

The current `san.ext` already contains both office and home IPs:

```text
subjectAltName=IP:192.168.1.6,IP:192.168.10.28,DNS:localhost
```

The Flutter Docker image trusts the local CA (`ca.crt`), so when the new IP is already in the certificate SAN list, **no CA regeneration or Docker image rebuild is needed**.

If you move to an IP not listed in the certificate SAN:

1. Add the new IP to `san.ext`.
2. Re-sign `server.crt` with the existing local CA (`ca.crt` / `ca.key`).
3. Restart the proxy.
4. Keep using the same CA so the Flutter Docker image continues to trust it.

## Restart services

### Proxy

From the local-tls folder:

```powershell
$dir = 'C:\Users\LEGION\AppData\Local\Temp\opencode\local-tls'
$conn = Get-NetTCPConnection -State Listen -LocalPort 8443 -ErrorAction SilentlyContinue
if ($conn) { $conn | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force } }
Start-Process -FilePath 'node.exe' -ArgumentList 'proxy.cjs' -WorkingDirectory $dir `
  -RedirectStandardOutput "$dir\proxy.out.log" `
  -RedirectStandardError "$dir\proxy.err.log" `
  -WindowStyle Hidden
Get-Content "$dir\proxy.out.log"
```

Expected log line:

```text
local https pub proxy on 8443 -> Host <NEW_IP>:8081
```

### Backend

Restart the backend after editing its `.env` files; it reads environment variables at process start:

```powershell
cd D:\Projects\fintect\superapp\superapp-poc\superapp_backend
pnpm start:dev
```

If a Nest watch process is already running, it will not reload `.env` automatically. Stop it and start it again. Confirm its startup log shows the new LAN address:

```text
Backend API listening on: http://0.0.0.0:3000 (LAN: http://<NEW_IP>:3000)
```

## Verification

1. Proxy listens on `8443` and backend is healthy:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3000,8443 |
  Select-Object LocalAddress, LocalPort, OwningProcess

Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing
```

Expected: `200 OK` with JSON `"status":"ok"`.

2. HTTPS pub proxy works with the local CA and LAN IP. From Node in the repo:

```powershell
@'
const https = require('https');
const fs = require('fs');
const ca = fs.readFileSync('C:/Users/LEGION/AppData/Local/Temp/opencode/local-tls/ca.crt');
https.get({
  host: '192.168.10.28',
  port: 8443,
  path: '/repository/pub-group/',
  ca,
  headers: { Host: '192.168.10.28:8443' },
  timeout: 8000,
}, (res) => {
  console.log('status=' + res.statusCode);
  res.resume();
  res.on('end', () => process.exit(res.statusCode === 200 ? 0 : 1));
}).on('error', (e) => { console.error(e); process.exit(1); });
'@ | node -
```

Expected: `status=200`.

3. If the host works but a Jenkins/Docker build cannot reach the proxy, check Windows Firewall inbound access for Node/port `8443` on the current network profile and confirm Docker containers can route to `<NEW_IP>`.

## Reminder

- Do not commit `.env` or `.env.development`; they are local-only.
- The old IP in unit-test fixtures is test data only; runtime code uses `SUPER_APP_PUB_URL` and `MOBILE_API_BASE_URL`.
