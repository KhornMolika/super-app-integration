<#
.SYNOPSIS
    Auto-detect the active LAN IPv4 address and sync the ignored local dev config.

.DESCRIPTION
    Local LAN development only. Production already uses a stable HTTPS endpoint
    (.env.production: https://app.fintechcenterfsa.com/api) and is never touched.

    The script:
      1. Detects the IPv4 address of the interface with the default route
         (override with -IpAddress).
      2. Updates the ignored backend .env and .env.development:
           MOBILE_API_BASE_URL=http://<IP>:<PORT>
           SUPER_APP_PUB_URL=https://<IP>:<PROXY_PORT>/repository/pub-group
           ALLOW_INSECURE_RELEASE_API_BASE_URL=true
         Existing stable remote HTTPS URLs (e.g. the production domain) are
         preserved unless -Force is passed.
      3. Updates the local HTTPS pub proxy .env
         (PUB_PROXY_UPSTREAM_HOST=<IP>:8081) and starts/restarts the proxy.
      4. Checks the local TLS certificate SAN; if the detected IP is missing,
         adds it to san.ext and re-signs server.crt with the local dev CA.
      5. If the backend is running under `nest start --watch`, reloads it so
         the new env values are picked up.

.EXAMPLE
    .\scripts\sync-local-ip.ps1
    .\scripts\sync-local-ip.ps1 -DryRun
    .\scripts\sync-local-ip.ps1 -IpAddress 192.168.1.50
    .\scripts\sync-local-ip.ps1 -SkipProxyRestart -SkipCertificateCheck
#>
[CmdletBinding()]
param(
    [string]$IpAddress,

    [string]$LocalTlsDir = (Join-Path $env:TEMP 'opencode\local-tls'),

    [int]$BackendPort = 3000,

    [switch]$DryRun,

    [switch]$Force,

    [switch]$SkipProxyRestart,

    [switch]$SkipCertificateCheck
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = (Resolve-Path (Join-Path $scriptDir '..')).Path
$backendDir = Join-Path $rootDir 'superapp_backend'

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host " [OK] $Message" -ForegroundColor Green
}

function Write-Info {
    param([string]$Message)
    Write-Host " [INFO] $Message" -ForegroundColor Gray
}

function Write-Warn {
    param([string]$Message)
    Write-Host " [WARN] $Message" -ForegroundColor Yellow
}

function Test-IsPrivateIPv4 {
    param([string]$Value)
    $parsed = $null
    if (-not [System.Net.IPAddress]::TryParse($Value, [ref]$parsed)) { return $false }
    if ($parsed.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { return $false }
    $bytes = $parsed.GetAddressBytes()
    if ($bytes[0] -eq 10) { return $true }
    if ($bytes[0] -eq 172 -and $bytes[1] -ge 16 -and $bytes[1] -le 31) { return $true }
    if ($bytes[0] -eq 192 -and $bytes[1] -eq 168) { return $true }
    return $false
}

function Get-ActiveLanIp {
    if ($IpAddress) {
        $parsed = $null
        if (-not [System.Net.IPAddress]::TryParse($IpAddress, [ref]$parsed)) {
            throw "Invalid -IpAddress '$IpAddress'."
        }
        if ($IpAddress -like '127.*' -or $IpAddress -like '169.254.*') {
            throw "-IpAddress must be the LAN address, not loopback/link-local."
        }
        return $IpAddress
    }

    $routes = @()
    try {
        $routes = @(
            Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
                Where-Object { $_.NextHop -and $_.NextHop -ne '0.0.0.0' } |
                Sort-Object RouteMetric, InterfaceMetric
        )
    } catch { }

    foreach ($route in $routes) {
        $addr = Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $route.InterfaceIndex -ErrorAction SilentlyContinue |
            Where-Object {
                $_.AddressState -eq 'Preferred' -and
                $_.IPAddress -notlike '127.*' -and
                $_.IPAddress -notlike '169.254.*'
            } |
            Select-Object -First 1
        if ($addr) {
            Write-Info ("Detected {0} on '{1}' (default route)." -f $addr.IPAddress, $addr.InterfaceAlias)
            return $addr.IPAddress
        }
    }

    $fallback = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
            $_.AddressState -eq 'Preferred' -and
            $_.IPAddress -notlike '127.*' -and
            $_.IPAddress -notlike '169.254.*' -and
            (Test-IsPrivateIPv4 $_.IPAddress)
        } |
        Select-Object -First 1
    if ($fallback) {
        Write-Warn ("No default route found; using private address {0} on '{1}'." -f $fallback.IPAddress, $fallback.InterfaceAlias)
        return $fallback.IPAddress
    }

    throw "Could not auto-detect an active LAN IPv4 address. Re-run with -IpAddress <LAN_IP>."
}

function Get-UrlHost {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return '' }
    try { return ([System.Uri]$Url).Host.ToLowerInvariant() } catch { return '' }
}

function Test-IsLocalOrPrivateHost {
    param([string]$HostName)
    if ([string]::IsNullOrWhiteSpace($HostName)) { return $false }
    $h = $HostName.ToLowerInvariant()
    if ($h -eq 'localhost' -or $h -eq '127.0.0.1' -or $h -eq '::1' -or $h -eq '10.0.2.2' -or $h -eq 'host.docker.internal' -or $h.EndsWith('.local')) {
        return $true
    }
    return (Test-IsPrivateIPv4 $h)
}

function Test-IsStableRemoteUrl {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return $false }
    $h = Get-UrlHost $Url
    if (-not $h) { return $false }
    return -not (Test-IsLocalOrPrivateHost $h)
}

function Read-EnvState {
    param([string]$Path)
    $lines = New-Object 'System.Collections.Generic.List[string]'
    $newline = "`r`n"
    $exists = Test-Path -LiteralPath $Path
    if ($exists) {
        $raw = [System.IO.File]::ReadAllText($Path)
        if ($raw -match "`r`n") { $newline = "`r`n" } elseif ($raw -match "`n") { $newline = "`n" }
        $parts = $raw -split "\r?\n"
        foreach ($part in $parts) { $lines.Add([string]$part) }
        while ($lines.Count -gt 0 -and $lines[$lines.Count - 1] -eq '') {
            $lines.RemoveAt($lines.Count - 1)
        }
    }
    return @{
        Path = $Path
        Exists = $exists
        Lines = $lines
        Newline = $newline
        Original = if ($exists) { [System.IO.File]::ReadAllText($Path) } else { '' }
    }
}

function Get-EnvValue {
    param($State, [string]$Key)
    $pattern = '^\s*' + [regex]::Escape($Key) + '\s*=(.*)$'
    foreach ($line in $State.Lines) {
        if ($line -match $pattern) {
            $value = $Matches[1].Trim()
            if ($value.Length -ge 2) {
                $first = $value.Substring(0, 1)
                $last = $value.Substring($value.Length - 1, 1)
                if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
                    $value = $value.Substring(1, $value.Length - 2)
                }
            }
            return $value
        }
    }
    return $null
}

function Set-EnvValue {
    param($State, [string]$Key, [string]$Value)
    $pattern = '^\s*' + [regex]::Escape($Key) + '\s*='
    for ($i = 0; $i -lt $State.Lines.Count; $i++) {
        if ($State.Lines[$i] -match $pattern) {
            $desired = "$Key=$Value"
            if ($State.Lines[$i] -ceq $desired) { return $false }
            $State.Lines[$i] = $desired
            return $true
        }
    }
    $State.Lines.Add("$Key=$Value")
    return $true
}

function Write-EnvState {
    param($State)
    $text = ($State.Lines -join $State.Newline)
    if ($State.Lines.Count -gt 0) { $text += $State.Newline }
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($State.Path, $text, $encoding)
}

function Get-ListeningPids {
    param([int]$Port)
    $result = @()
    $netstat = & netstat -ano -p TCP 2>$null
    foreach ($line in $netstat) {
        if ($line -match "^\s*TCP\s+\S+:$Port\s+\S+\s+LISTENING\s+(\d+)\s*$") {
            $result += [int]$Matches[1]
        }
    }
    return @($result | Sort-Object -Unique)
}

function Find-OpenSsl {
    $cmd = Get-Command openssl -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        'C:\Program Files\Git\usr\bin\openssl.exe',
        'C:\Program Files\Git\mingw64\bin\openssl.exe'
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    return $null
}

$ip = Get-ActiveLanIp
$backendEnvPaths = @(
    @(
        (Join-Path $backendDir '.env'),
        (Join-Path $backendDir '.env.development')
    ) | Where-Object { Test-Path -LiteralPath $_ }
)

if ($backendEnvPaths.Count -eq 0) {
    throw "No local backend env files found under $backendDir."
}

# Proxy port comes from the local TLS proxy env (default 8443).
$proxyEnvPath = Join-Path $LocalTlsDir '.env'
$proxyEnvState = $null
$proxyPort = 8443
if (Test-Path -LiteralPath $LocalTlsDir) {
    $proxyEnvState = Read-EnvState -Path $proxyEnvPath
    $existingProxyPort = Get-EnvValue -State $proxyEnvState -Key 'PUB_PROXY_PORT'
    if ($existingProxyPort -and ($existingProxyPort -match '^\d+$')) {
        $proxyPort = [int]$existingProxyPort
    }
}

$anyBackendEnvChanged = $false
$backendPorts = @()

# -------------------------------------------------------------
# 1. Backend local env files (.env.production is intentionally NOT touched)
# -------------------------------------------------------------
Write-Step "Syncing local backend env files to LAN IP $ip"

foreach ($envPath in $backendEnvPaths) {
    $state = Read-EnvState -Path $envPath
    $fileLabel = Split-Path -Leaf $envPath

    $filePort = $BackendPort
    $envPort = Get-EnvValue -State $state -Key 'PORT'
    if ($envPort -and ($envPort -match '^\d+$')) { $filePort = [int]$envPort }
    $backendPorts += $filePort

    $existingApi = Get-EnvValue -State $state -Key 'MOBILE_API_BASE_URL'
    $existingPub = Get-EnvValue -State $state -Key 'SUPER_APP_PUB_URL'
    $stableApi = (-not $Force) -and (Test-IsStableRemoteUrl $existingApi)
    $stablePub = (-not $Force) -and (Test-IsStableRemoteUrl $existingPub)

    $desiredApi = "http://${ip}:${filePort}"
    $desiredPub = "https://${ip}:${proxyPort}/repository/pub-group"

    $changedKeys = @()

    if ($stableApi) {
        Write-Info "$fileLabel keeps stable remote MOBILE_API_BASE_URL=$existingApi"
    } else {
        if (Set-EnvValue -State $state -Key 'MOBILE_API_BASE_URL' -Value $desiredApi) {
            $changedKeys += "MOBILE_API_BASE_URL: $existingApi -> $desiredApi"
        }
        if ($desiredApi.StartsWith('http://')) {
            $existingFlag = Get-EnvValue -State $state -Key 'ALLOW_INSECURE_RELEASE_API_BASE_URL'
            if ($existingFlag -ne 'true') {
                if (Set-EnvValue -State $state -Key 'ALLOW_INSECURE_RELEASE_API_BASE_URL' -Value 'true') {
                    $changedKeys += "ALLOW_INSECURE_RELEASE_API_BASE_URL: true"
                }
            }
        }
    }

    if ($stablePub) {
        Write-Info "$fileLabel keeps stable remote SUPER_APP_PUB_URL=$existingPub"
    } else {
        if (Set-EnvValue -State $state -Key 'SUPER_APP_PUB_URL' -Value $desiredPub) {
            $changedKeys += "SUPER_APP_PUB_URL: $existingPub -> $desiredPub"
        }
    }

    if ($changedKeys.Count -gt 0) {
        if (-not $DryRun) { Write-EnvState -State $state }
        $anyBackendEnvChanged = $true
        foreach ($ck in $changedKeys) {
            Write-Ok ("{0}: {1}" -f $fileLabel, $ck)
        }
    } else {
        Write-Info "$fileLabel already up to date."
    }
}

# -------------------------------------------------------------
# 2. Local HTTPS pub proxy env + certificate SAN
# -------------------------------------------------------------
if (-not (Test-Path -LiteralPath $LocalTlsDir)) {
    Write-Warn "Local TLS proxy directory not found: $LocalTlsDir (skipping proxy update/restart)."
} else {
    Write-Step "Syncing local pub proxy config in $LocalTlsDir"

    $desiredUpstream = "${ip}:8081"
    $changedProxy = @()
    if (Set-EnvValue -State $proxyEnvState -Key 'PUB_PROXY_PORT' -Value ([string]$proxyPort)) {
        $changedProxy += "PUB_PROXY_PORT=$proxyPort"
    }
    $existingUpstream = Get-EnvValue -State $proxyEnvState -Key 'PUB_PROXY_UPSTREAM_HOST'
    if (Set-EnvValue -State $proxyEnvState -Key 'PUB_PROXY_UPSTREAM_HOST' -Value $desiredUpstream) {
        $changedProxy += "PUB_PROXY_UPSTREAM_HOST: $existingUpstream -> $desiredUpstream"
    }
    if ($changedProxy.Count -gt 0) {
        if (-not $DryRun) { Write-EnvState -State $proxyEnvState }
        foreach ($c in $changedProxy) { Write-Ok (".env: $c") }
    } else {
        Write-Info "Proxy .env already up to date."
    }

    if (-not $SkipCertificateCheck) {
        $openssl = Find-OpenSsl
        $serverCrt = Join-Path $LocalTlsDir 'server.crt'
        $serverKey = Join-Path $LocalTlsDir 'server.key'
        $serverCsr = Join-Path $LocalTlsDir 'server.csr'
        $sanExt = Join-Path $LocalTlsDir 'san.ext'
        $caCrt = Join-Path $LocalTlsDir 'ca.crt'
        $caKey = Join-Path $LocalTlsDir 'ca.key'
        $caSerial = Join-Path $LocalTlsDir 'ca.srl'

        $certHasIp = $false
        if ($openssl -and (Test-Path -LiteralPath $serverCrt)) {
            $sanOutput = (& $openssl x509 -in $serverCrt -noout -ext subjectAltName 2>$null | Out-String)
            if ($sanOutput -match ("IP Address:" + [regex]::Escape($ip) + "(?:\s|,|$)")) {
                $certHasIp = $true
            }
        } elseif (Test-Path -LiteralPath $sanExt) {
            $sanText = Get-Content -LiteralPath $sanExt -Raw
            if ($sanText -match ("IP:" + [regex]::Escape($ip) + "(?:\s|,|$)")) { $certHasIp = $true }
        }

        if ($certHasIp) {
            Write-Ok "TLS certificate SAN already includes $ip."
        } else {
            Write-Warn "TLS certificate SAN does not include $ip; updating SAN / re-signing with local dev CA..."

            if (-not (Test-Path -LiteralPath $sanExt)) {
                Write-Warn "san.ext not found at $sanExt; cannot auto-resign certificate."
            } else {
                $sanRaw = [System.IO.File]::ReadAllText($sanExt)
                $sanLinePattern = '(?m)^subjectAltName=(.+)$'
                if ($sanRaw -match $sanLinePattern) {
                    $lineValue = $Matches[1].Trim()
                    if ($lineValue -notmatch ("IP:" + [regex]::Escape($ip) + "(?:\s|,|$)")) {
                        $sanRaw = [regex]::Replace($sanRaw, $sanLinePattern, {
                            param($m)
                            $val = $m.Groups[1].Value.Trim().TrimEnd(',')
                            return "subjectAltName=$val,IP:$ip"
                        })
                    }
                } else {
                    $sanRaw = $sanRaw.TrimEnd() + "`r`nsubjectAltName=IP:$ip`r`n"
                }
                if (-not $DryRun) {
                    [System.IO.File]::WriteAllText($sanExt, $sanRaw, (New-Object System.Text.UTF8Encoding($false)))
                    Write-Ok "Updated san.ext with IP:$ip"
                } else {
                    Write-Info "[DryRun] Would update san.ext with IP:$ip"
                }

                $canResign = $openssl -and (Test-Path -LiteralPath $serverCsr) -and (Test-Path -LiteralPath $serverKey) -and (Test-Path -LiteralPath $caCrt) -and (Test-Path -LiteralPath $caKey)
                if (-not $canResign) {
                    Write-Warn "Cannot re-sign automatically (openssl or cert files missing). Re-sign server.crt manually per docs/local-development-ip-switching.md."
                } elseif ($DryRun) {
                    Write-Info "[DryRun] Would re-sign server.crt with the local dev CA."
                } else {
                    if (Test-Path -LiteralPath $serverCrt) {
                        Copy-Item -LiteralPath $serverCrt -Destination ($serverCrt + '.bak') -Force
                    }
                    $sslArgs = @(
                        'x509', '-req',
                        '-in', $serverCsr,
                        '-CA', $caCrt,
                        '-CAkey', $caKey
                    )
                    if (Test-Path -LiteralPath $caSerial) {
                        $sslArgs += @('-CAserial', $caSerial)
                    } else {
                        $sslArgs += '-CAcreateserial'
                    }
                    $sslArgs += @('-out', $serverCrt, '-days', '3650', '-sha256', '-extfile', $sanExt)
                    & $openssl @sslArgs 2>$null | Out-Null
                    if ($LASTEXITCODE -ne 0) {
                        if (Test-Path -LiteralPath ($serverCrt + '.bak')) {
                            Copy-Item -LiteralPath ($serverCrt + '.bak') -Destination $serverCrt -Force
                        }
                        Write-Warn "Failed to re-sign server.crt. Restored previous certificate."
                    } else {
                        Write-Ok "Re-signed server.crt for $ip using the local dev CA (existing ca.crt is still trusted by the Flutter image)."
                    }
                }
            }
        }
    } else {
        Write-Info "Skipping certificate SAN check (-SkipCertificateCheck)."
    }

    if ($SkipProxyRestart) {
        Write-Info "Skipping proxy restart (-SkipProxyRestart)."
    } elseif ($DryRun) {
        Write-Info "[DryRun] Would restart the local HTTPS pub proxy on port $proxyPort."
    } else {
        Write-Step "Restarting local HTTPS pub proxy on port $proxyPort"
        $proxyScript = Join-Path $LocalTlsDir 'proxy.cjs'
        if (-not (Test-Path -LiteralPath $proxyScript)) {
            Write-Warn "proxy.cjs not found at $proxyScript; skipping proxy restart."
        } else {
            $listeners = @(Get-ListeningPids -Port $proxyPort)
            foreach ($listenerPid in $listeners) {
                $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction SilentlyContinue
                $cmdLine = if ($proc) { [string]$proc.CommandLine } else { '' }
                if ($cmdLine -match 'proxy\.cjs') {
                    Stop-Process -Id $listenerPid -Force -ErrorAction SilentlyContinue
                } else {
                    throw "Port $proxyPort is in use by another process (PID $listenerPid). Stop it or use -SkipProxyRestart."
                }
            }
            for ($i = 0; $i -lt 20; $i++) {
                if (@(Get-ListeningPids -Port $proxyPort).Count -eq 0) { break }
                Start-Sleep -Milliseconds 250
            }

            $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
            if (-not $nodeCmd) { $nodeCmd = Get-Command node -ErrorAction SilentlyContinue }
            if (-not $nodeCmd) { throw "node.exe not found on PATH; cannot start proxy." }

            $outLog = Join-Path $LocalTlsDir 'proxy.out.log'
            $errLog = Join-Path $LocalTlsDir 'proxy.err.log'
            try { [System.IO.File]::WriteAllText($outLog, '') } catch { }
            try { [System.IO.File]::WriteAllText($errLog, '') } catch { }

            Start-Process -FilePath $nodeCmd.Source -ArgumentList 'proxy.cjs' -WorkingDirectory $LocalTlsDir `
                -RedirectStandardOutput $outLog -RedirectStandardError $errLog -WindowStyle Hidden | Out-Null

            $started = $false
            for ($i = 0; $i -lt 40; $i++) {
                Start-Sleep -Milliseconds 250
                if (@(Get-ListeningPids -Port $proxyPort).Count -gt 0) { $started = $true; break }
            }
            if (-not $started) {
                $errText = ''
                try { $errText = Get-Content -LiteralPath $errLog -Raw -ErrorAction SilentlyContinue } catch { }
                throw "Proxy did not start listening on port $proxyPort. $errText"
            }
            $logLine = ''
            try { $logLine = (Get-Content -LiteralPath $outLog -ErrorAction SilentlyContinue | Select-Object -Last 1) } catch { }
            Write-Ok "Proxy listening on $proxyPort. $logLine"
        }
    }
}

# -------------------------------------------------------------
# 3. Reload running backend watcher (nest start --watch)
# -------------------------------------------------------------
if (-not $DryRun) {
    if ($anyBackendEnvChanged) {
        Write-Step "Reloading local backend so new env values are loaded"
        $ports = @($backendPorts | Sort-Object -Unique)
        $watcher = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -match 'nest\.js"?\s+start\s+--watch' } |
            Select-Object -First 1

        $reloaded = $false
        foreach ($port in $ports) {
            $oldPids = @(Get-ListeningPids -Port $port)
            if ($oldPids.Count -eq 0) {
                Write-Info "Backend is not listening on port $port; it will use the updated env on next start."
                $reloaded = $true
                continue
            }
            if (-not $watcher) {
                Write-Warn "Backend on port $port is running without a Nest watch process; restart it manually (pnpm start:dev) to load the new env."
                continue
            }
            $mainFile = Join-Path $backendDir 'src\main.ts'
            if (-not (Test-Path -LiteralPath $mainFile)) {
                Write-Warn "src/main.ts not found; restart the backend manually."
                continue
            }
            (Get-Item -LiteralPath $mainFile).LastWriteTime = Get-Date
            $newPids = @()
            for ($i = 0; $i -lt 80; $i++) {
                Start-Sleep -Milliseconds 500
                $current = @(Get-ListeningPids -Port $port)
                if ($current.Count -gt 0 -and (@($current | Where-Object { $oldPids -notcontains $_ }).Count -gt 0)) {
                    $newPids = $current
                    break
                }
            }
            if ($newPids.Count -gt 0) {
                Write-Ok "Backend reloaded on port $port (PID $($newPids -join ', '))."
                $reloaded = $true
            } else {
                Write-Warn "Backend watcher did not restart within 40s; restart pnpm start:dev manually."
            }

            # Wait for health once the new listener is up.
            for ($i = 0; $i -lt 30; $i++) {
                try {
                    $resp = Invoke-WebRequest -Uri "http://localhost:$port/api/health" -UseBasicParsing -TimeoutSec 3
                    if ($resp.StatusCode -eq 200) {
                        Write-Ok "Backend health check on port $port returned 200."
                        break
                    }
                } catch { }
                Start-Sleep -Milliseconds 500
            }
        }
        if (-not $reloaded) {
            Write-Warn "Backend reload could not be confirmed; restart the backend before triggering the release build."
        }
    } else {
        Write-Info "Backend env files unchanged; no backend reload needed."
    }
} elseif ($anyBackendEnvChanged) {
    Write-Info "[DryRun] Backend env would change; watcher reload would be triggered."
}

Write-Step "Done"
Write-Host " LAN IP      : $ip" -ForegroundColor White
Write-Host " API base    : http://${ip}:$BackendPort (local .env/.env.development)" -ForegroundColor White
Write-Host " Pub gateway : https://${ip}:${proxyPort}/repository/pub-group" -ForegroundColor White
Write-Host " Production  : .env.production is never modified (stable https://app.fintechcenterfsa.com/api)." -ForegroundColor White
Write-Host ""
Write-Host " Next: trigger a new official release build in Backoffice (use the next version, e.g. v1.0.1 if v1.0.0 already exists), then install the new APK." -ForegroundColor Yellow
