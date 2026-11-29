    param(
        [ValidateSet("prod", "local", "usb", "custom")]
        [string]$Target = $(if ($env:SUPERAPP_TARGET_ENV) { $env:SUPERAPP_TARGET_ENV } else { "prod" }),
        [string]$ApiBaseUrl = "",
        [string]$ReleaseVersion = "v0.0.1",
        [string]$BuildType = $(if ($env:SUPERAPP_TEST_APK_BUILD_MODE) { $env:SUPERAPP_TEST_APK_BUILD_MODE } else { "release" }),
        [string]$AppName = "superapp",
        [switch]$OfficialRelease = $false
    )

function Get-DynamicLanIp {
    # 1. Primary: OS routing table via dummy UDP connect (100% accurate on active network)
    try {
        $socket = New-Object System.Net.Sockets.Socket([System.Net.Sockets.AddressFamily]::InterNetwork, [System.Net.Sockets.SocketType]::Dgram, [System.Net.Sockets.ProtocolType]::Udp)
        $socket.Connect("8.8.8.8", 65530)
        $ip = $socket.LocalEndPoint.Address.IPAddressToString
        $socket.Close()
        if ($ip -and $ip -notmatch '^(127\.|169\.254\.|0\.)') { return $ip }
    } catch {}

    # 2. Secondary: Active Wi-Fi or Wireless adapter
    try {
        $wifi = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.InterfaceAlias -match "Wi-Fi|Wireless|WLAN" -and $_.IPAddress -notmatch '^(127\.|169\.254\.|0\.)' } |
            Select-Object -First 1
        if ($wifi) { return $wifi.IPAddress }
    } catch {}

    # 3. Tertiary: Physical Ethernet or LAN adapter (excluding virtual/WSL adapters)
    try {
        $adapter = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.InterfaceAlias -notmatch "vEthernet|WSL|Loopback|Virtual|Hyper-V|VMware|VirtualBox" -and $_.IPAddress -notmatch '^(127\.|169\.254\.|0\.)' } |
            Sort-Object InterfaceIndex |
            Select-Object -First 1
        if ($adapter) { return $adapter.IPAddress }
    } catch {}

    return "127.0.0.1"
}

# Resolve Target Backend API dynamically based on environment mode
$IsProd = ($Target -eq "prod") -or ($env:ENVIRONMENT -match "prod") -or ($env:NODE_ENV -eq "production")

if (-not $ApiBaseUrl) {
    if ($IsProd) {
        $ApiBaseUrl = if ($env:MOBILE_API_BASE_URL -and $env:MOBILE_API_BASE_URL -match "^https?://") { $env:MOBILE_API_BASE_URL } else { "https://app.fintechcenterfsa.com/api" }
    } elseif ($Target -eq "usb") {
        # ADB Reverse via USB Cable (phone connects to laptop port 3000 through USB)
        $ApiBaseUrl = "http://127.0.0.1:3000"
    } else {
        # Dynamically detect active local Wi-Fi / LAN IP
        $lanIp = Get-DynamicLanIp
        $ApiBaseUrl = "http://${lanIp}:3000"
    }
}

if (-not $IsProd -and $Target -ne "usb") {
    $lanIp = Get-DynamicLanIp
    if ($ApiBaseUrl -match "localhost|127\.0\.0\.1|0\.0\.0\.0" -or $ApiBaseUrl -match "https?://\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}") {
        $ApiBaseUrl = $ApiBaseUrl -replace "(localhost|127\.0\.0\.1|0\.0\.0\.0|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})", $lanIp
        Write-Host "[CONFIG] Updated ApiBaseUrl with current active Wi-Fi LAN IP: $ApiBaseUrl" -ForegroundColor Green
    }
}

$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
while ($ProjectRoot -and -not (Test-Path (Join-Path $ProjectRoot "super-app"))) {
    $parent = Split-Path -Parent $ProjectRoot
    if (-not $parent -or $parent -eq $ProjectRoot) { break }
    $ProjectRoot = $parent
}

$MobileAppDir = Join-Path $ProjectRoot "super-app"
$NexusUrl = $env:NEXUS_BASE_URL
if (-not $NexusUrl) { $NexusUrl = "http://localhost:8081" }
$NexusUrl = $NexusUrl.TrimEnd('/')

$NexusUser = if ($env:NEXUS_ADMIN_USER) { $env:NEXUS_ADMIN_USER } else { "admin" }
$NexusPass = if ($env:NEXUS_ADMIN_PASSWORD) { $env:NEXUS_ADMIN_PASSWORD } elseif ($env:NEXUS_PASSWORD) { $env:NEXUS_PASSWORD } else { "" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " [BUILD] Compiling Size-Optimized FSA Super App APK" -ForegroundColor Cyan
Write-Host " Target Architecture : android-arm64" -ForegroundColor Cyan
Write-Host " App Name            : $AppName" -ForegroundColor Cyan
Write-Host " Release Version     : $ReleaseVersion" -ForegroundColor Cyan
Write-Host " Build Type          : $BuildType" -ForegroundColor Cyan
Write-Host " API Base URL        : $ApiBaseUrl" -ForegroundColor Cyan
Write-Host " Working Directory   : $MobileAppDir" -ForegroundColor Cyan
Write-Host " Nexus URL           : $NexusUrl" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

Set-Location $MobileAppDir

$FlutterBin = "flutter"
try {
    $found = Get-Command "flutter" -ErrorAction SilentlyContinue
    if ($found) {
        $FlutterBin = $found.Source
    } elseif (Test-Path "C:\flutter\flutter\bin\flutter.bat") {
        $FlutterBin = "C:\flutter\flutter\bin\flutter.bat"
    }
} catch {}

# Resolve buildType ('release' for OfficialRelease, 'debug' for test/QA builds)
$BuildSetType = if ($OfficialRelease) { "release" } else { "debug" }
$BackendPort = if ($env:PORT) { $env:PORT } else { "3000" }
$BackendBaseUrl = if ($env:CALLBACK_URL) {
    $env:CALLBACK_URL.Trim().TrimEnd('/') `
        -replace '/api/release-assembly/(build-callback|stage)$', '' `
        -replace '/release-assembly/(build-callback|stage)$', '' `
        -replace '/(build-callback|stage)$', ''
} else {
    "http://localhost:$BackendPort"
}
$BackendBaseUrl = $BackendBaseUrl.TrimEnd('/')

$DartBin = "dart"
try {
    $foundDart = Get-Command "dart" -ErrorAction SilentlyContinue
    if ($foundDart) {
        $DartBin = $foundDart.Source
    } else {
        $flutterDir = Split-Path -Parent $FlutterBin
        $candidateDart = Join-Path $flutterDir "dart.bat"
        if (Test-Path $candidateDart) { $DartBin = $candidateDart }
    }
} catch {}

# 1. Sync Flutter mini apps from backend (/api/release-assembly/build-miniapps?buildType=...)
$MiniAppsFile = Join-Path $MobileAppDir "build-miniapps.json"
$MiniAppsUrl = if ($env:BUILD_MINIAPPS_URL) {
    $sep = if ($env:BUILD_MINIAPPS_URL -match '\?') { '&' } else { '?' }
    if ($env:BUILD_MINIAPPS_URL -match 'buildType=') { $env:BUILD_MINIAPPS_URL } else { "$($env:BUILD_MINIAPPS_URL)${sep}buildType=$BuildSetType" }
} else {
    "$BackendBaseUrl/api/release-assembly/build-miniapps?buildType=$BuildSetType"
}
$SyncScript = Join-Path $MobileAppDir "tool/sync_miniapps.dart"

try {
    $headers = @{}
    if ($env:RELEASE_CALLBACK_TOKEN) { $headers["x-callback-token"] = $env:RELEASE_CALLBACK_TOKEN }
    $planResp = Invoke-WebRequest -Uri $MiniAppsUrl -Headers $headers -TimeoutSec 30 -UseBasicParsing
    [System.IO.File]::WriteAllText($MiniAppsFile, $planResp.Content)
    $plan = $planResp.Content | ConvertFrom-Json
    if ($null -eq $plan.packages -or -not ($plan.registryDart -is [string]) -or -not $plan.registryDart.StartsWith("// AUTO-GENERATED")) {
        throw "Invalid build-miniapps.json response from $MiniAppsUrl"
    }
    $skippedList = @($plan.skipped) | Where-Object { $_ -ne $null }
    if ($OfficialRelease -and $skippedList.Count -gt 0) {
        throw "Release build-miniapps skipped $($skippedList.Count) mini app(s): $(($skippedList | ConvertTo-Json -Compress))"
    }
    if (-not $OfficialRelease) {
        $allowedDebugReasons = @("security scan failed", "its last test build failed", "approved, but its test build has not been started")
        foreach ($s in $skippedList) {
            $st = if ($s.stage) { "$($s.stage)".ToUpper() } elseif ($s.status) { "$($s.status)".ToUpper() } else { "" }
            if ($st -eq "ACTIVE" -or $st -eq "LIVE") {
                throw "Debug build-miniapps skipped ACTIVE/LIVE mini app: $($s.appId) ($($s.reason))"
            }
            $reasonStr = "$($s.reason)"
            $isExpected = $false
            foreach ($allowed in $allowedDebugReasons) {
                if ($reasonStr.Contains($allowed)) { $isExpected = $true; break }
            }
            if (-not $isExpected) {
                throw "Debug build-miniapps skipped mini app for unexpected reason: $($s.appId) ($reasonStr)"
            }
        }
    }
    if (-not (Test-Path $SyncScript)) {
        throw "sync_miniapps.dart not found at $SyncScript"
    }
    $syncArgs = @("run", $SyncScript)
    if ($OfficialRelease -and (Select-String -Path $SyncScript -Pattern "--strict" -SimpleMatch -Quiet)) {
        $syncArgs += "--strict"
    }
    $syncArgs += @($MiniAppsFile, $MobileAppDir)
    & $DartBin @syncArgs
    if ($LASTEXITCODE -ne 0) {
        throw "tool/sync_miniapps.dart exited with code $LASTEXITCODE"
    }
    Write-Host "Mini app packages synced ($BuildSetType): $(@($plan.packages).Count)" -ForegroundColor Cyan
} catch {
    if ($OfficialRelease -or $env:CALLBACK_URL -or $env:BUILD_MINIAPPS_URL) {
        Write-Error "Mini app sync failed ($MiniAppsUrl): $($_.Exception.Message)"
        exit 1
    }
    Write-Host "WARNING: Could not sync mini apps ($MiniAppsUrl): $($_.Exception.Message). Continuing local non-release build." -ForegroundColor DarkYellow
}

# 2. Native SDK mini apps for this build (android/app/build.gradle.kts and ios/Podfile read the file)
$NativeSdkFile = Join-Path $MobileAppDir "native_sdks.json"
$ManifestUrl = if ($env:NATIVE_SDK_MANIFEST_URL) {
    $sep = if ($env:NATIVE_SDK_MANIFEST_URL -match '\?') { '&' } else { '?' }
    if ($env:NATIVE_SDK_MANIFEST_URL -match 'buildType=') { $env:NATIVE_SDK_MANIFEST_URL } else { "$($env:NATIVE_SDK_MANIFEST_URL)${sep}buildType=$BuildSetType" }
} else {
    "$BackendBaseUrl/api/release-assembly/native-sdk-manifest?buildType=$BuildSetType"
}
try {
    $headers = @{}
    if ($env:RELEASE_CALLBACK_TOKEN) { $headers["x-callback-token"] = $env:RELEASE_CALLBACK_TOKEN }
    $response = Invoke-WebRequest -Uri $ManifestUrl -Headers $headers -TimeoutSec 20 -UseBasicParsing
    # Save the JSON exactly as sent (no BOM, no re-serialising)
    [System.IO.File]::WriteAllText($NativeSdkFile, $response.Content)
    $manifest = $response.Content | ConvertFrom-Json
    Write-Host "Native SDKs in this build: $(@($manifest.dependencies).Count)" -ForegroundColor Cyan
    foreach ($s in @($manifest.skipped)) { if ($s) { Write-Host "  skipped $($s.appId): $($s.reason)" -ForegroundColor DarkYellow } }
} catch {
    if (Test-Path $NativeSdkFile) { Remove-Item $NativeSdkFile -Force }
    if ($OfficialRelease -or $env:CALLBACK_URL -or $env:NATIVE_SDK_MANIFEST_URL) {
        Write-Error "Native SDK manifest fetch failed ($ManifestUrl): $($_.Exception.Message)"
        exit 1
    }
    Write-Host "Could not read the Native SDK list ($ManifestUrl): $($_.Exception.Message). Building without Native SDK mini apps." -ForegroundColor DarkYellow
}

# Mini app packages come from the /pub gateway (pubspec.yaml); the build token reads them.
# pub stores only the variable name, never the token.
$PubGateway = if ($env:SUPER_APP_PUB_URL) { $env:SUPER_APP_PUB_URL.TrimEnd('/') } else { "https://app.fintechcenterfsa.com/pub" }
if ($env:RELEASE_CALLBACK_TOKEN) {
    $env:FSA_PUB_TOKEN = $env:RELEASE_CALLBACK_TOKEN
    & $FlutterBin pub token add $PubGateway --env-var FSA_PUB_TOKEN | Out-Null
} else {
    Write-Host "RELEASE_CALLBACK_TOKEN is not set: mini app packages from $PubGateway cannot be read." -ForegroundColor DarkYellow
}

Write-Host "Resolving Flutter dependencies with $FlutterBin..." -ForegroundColor Yellow
& $FlutterBin pub get
if ($LASTEXITCODE -ne 0) {
    Write-Error "flutter pub get failed!"
    exit 1
}

$SuperAppBuildDefine = "--dart-define=SUPERAPP_BUILD=$BuildSetType"
if ($BuildType -eq "release") {
    Write-Host "Building size-optimized ARM64 release APK (AOT + Tree-Shaking, API: $ApiBaseUrl, SUPERAPP_BUILD=$BuildSetType)..." -ForegroundColor Yellow
    $buildArgs = @("build", "apk", "--release", "--target-platform", "android-arm64", "--tree-shake-icons", "--dart-define=API_BASE_URL=$ApiBaseUrl", $SuperAppBuildDefine)
    if (-not $OfficialRelease -and -not $IsProd -and $ApiBaseUrl -match "^http://") {
        $buildArgs += "--dart-define=ALLOW_CLEARTEXT=true"
    }
    & $FlutterBin @buildArgs
    $OutputApk = Join-Path $MobileAppDir "build/app/outputs/flutter-apk/app-release.apk"
} else {
    Write-Host "Building ARM64 debug test APK for internal QA & testing (API: $ApiBaseUrl, SUPERAPP_BUILD=$BuildSetType)..." -ForegroundColor Yellow
    $buildArgs = @("build", "apk", "--debug", "--target-platform", "android-arm64", "--dart-define=API_BASE_URL=$ApiBaseUrl", $SuperAppBuildDefine)
    if (-not $OfficialRelease -and -not $IsProd) {
        $buildArgs += "--dart-define=ALLOW_CLEARTEXT=true"
    }
    & $FlutterBin @buildArgs
    $OutputApk = Join-Path $MobileAppDir "build/app/outputs/flutter-apk/app-debug.apk"
}

if ($LASTEXITCODE -ne 0) {
    Write-Error "Flutter APK compilation failed!"
    exit 1
}

$BackofficePublic = Join-Path $ProjectRoot "superapp_backoffice/public"

if (Test-Path $OutputApk) {
    # Keep only 1 active superapp-test.apk cache in public/ (never overwrite it on -OfficialRelease)
    if (-not $OfficialRelease -and (Test-Path $BackofficePublic)) {
        Copy-Item -Path $OutputApk -Destination (Join-Path $BackofficePublic "superapp-test.apk") -Force
        Write-Host "[OK] Updated active superapp-test.apk in backoffice public directory." -ForegroundColor Cyan
    }
    $sizeMb = [math]::round((Get-Item $OutputApk).Length / 1MB, 2)
    Write-Host "[OK] $BuildType APK generated successfully! Size: $sizeMb MB" -ForegroundColor Green

    # Publish to Nexus as Single Source of Truth for all versions
    try {
        $b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${NexusUser}:${NexusPass}"))
        $headers = @{
            Authorization = "Basic $b64"
            "Content-Type" = "application/vnd.android.package-archive"
        }

        if ($OfficialRelease) {
            # Official store release to app/play store: publish to protected apk-releases repository
            $repoName = "apk-releases"
            $targetName = "app-release.apk"
            $targets = @(
                "apk-releases/$AppName/latest/app-release.apk",
                "apk-releases/$AppName/$ReleaseVersion/app-release.apk",
                "apk-releases/$AppName/$ReleaseVersion/superapp-release-$ReleaseVersion.apk"
            )
            Write-Host "[NEXUS] Publishing official store release to $repoName repository..." -ForegroundColor Green
        } else {
            # Build & Move to Testing step: ONLY publish single standardized APK to apk-test-builds
            $repoName = "apk-test-builds"
            $targetName = "superapp-test-$ReleaseVersion.apk"
            $targets = @(
                "apk-test-builds/$AppName/$ReleaseVersion/superapp-test-$ReleaseVersion.apk"
            )
            Write-Host "[NEXUS] Publishing test build ($targetName) to $repoName repository..." -ForegroundColor Cyan
        }

        $curlCmd = Get-Command "curl.exe" -ErrorAction SilentlyContinue
        foreach ($destTarget in $targets) {
            $destUrl = "$NexusUrl/repository/$destTarget"
            if ($curlCmd) {
                Write-Host "Streaming $targetName to Nexus with native curl: $destUrl..." -ForegroundColor Cyan
                if ($NexusPass) {
                    & $curlCmd.Source -s -S -f -u "${NexusUser}:${NexusPass}" --upload-file "$OutputApk" "$destUrl"
                } else {
                    & $curlCmd.Source -s -S -f --upload-file "$OutputApk" "$destUrl"
                }
                if ($LASTEXITCODE -ne 0) {
                    throw "curl upload failed with exit code $LASTEXITCODE for $destUrl"
                }
            } else {
                Invoke-RestMethod -Uri $destUrl -Method Put -Headers $headers -InFile $OutputApk | Out-Null
            }
            Write-Host "[OK] Published ($targetName) to Nexus: $destUrl" -ForegroundColor Cyan
        }

        # Keep the Native SDK list beside the APK: which SDK versions this build contains
        if (Test-Path $NativeSdkFile) {
            $sdkListUrl = "$NexusUrl/repository/$repoName/$AppName/$ReleaseVersion/native_sdks.json"
            if ($curlCmd) {
                if ($NexusPass) {
                    & $curlCmd.Source -s -S -f -u "${NexusUser}:${NexusPass}" --upload-file "$NativeSdkFile" "$sdkListUrl"
                } else {
                    & $curlCmd.Source -s -S -f --upload-file "$NativeSdkFile" "$sdkListUrl"
                }
                if ($LASTEXITCODE -ne 0) {
                    throw "curl upload failed with exit code $LASTEXITCODE for $sdkListUrl"
                }
            } else {
                Invoke-RestMethod -Uri $sdkListUrl -Method Put -Headers @{ Authorization = "Basic $b64"; "Content-Type" = "application/json" } -InFile $NativeSdkFile | Out-Null
            }
            Write-Host "[OK] Native SDK list saved: $sdkListUrl" -ForegroundColor Cyan
        }
    } catch {
        if ($OfficialRelease) {
            Write-Error "[ERROR] Official release Nexus upload failed: $($_.Exception.Message)"
            exit 1
        }
        Write-Host "[WARN] Could not publish to Nexus: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

Write-Host "[DONE] Optimized Super App build completed successfully for $ReleaseVersion!" -ForegroundColor Green
