# scripts/build-sandbox.ps1
# Local fallback: compiles Flutter Web for the Super App.
#
# The Backoffice preview serves the newest build published to Nexus by Jenkins
# (superapp-web/latest.json). This script MUST NOT copy into
# superapp_backoffice/public/superapp-sandbox: Next.js would serve those stale
# static files before the /superapp-sandbox proxy route and hide newer builds.

$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
while ($ProjectRoot -and -not (Test-Path (Join-Path $ProjectRoot "super-app"))) {
    $parent = Split-Path -Parent $ProjectRoot
    if (-not $parent -or $parent -eq $ProjectRoot) { break }
    $ProjectRoot = $parent
}

$MobileAppDir = $env:MOBILE_APP_DIR
if ($MobileAppDir -and (Test-Path $MobileAppDir)) {
    $MobileAppDir = (Resolve-Path $MobileAppDir).Path
} elseif (Test-Path (Join-Path $ProjectRoot "super-app")) {
    $MobileAppDir = Join-Path $ProjectRoot "super-app"
} else {
    $MobileAppDir = Join-Path $ProjectRoot "super-app"
}

$env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')

$FlutterBin = "flutter"
try {
    $found = Get-Command "flutter" -ErrorAction SilentlyContinue
    if ($found) {
        $FlutterBin = $found.Source
    } elseif (Test-Path "C:\flutter\flutter\bin\flutter.bat") {
        $FlutterBin = "C:\flutter\flutter\bin\flutter.bat"
    } elseif (Test-Path "C:\flutter\bin\flutter.bat") {
        $FlutterBin = "C:\flutter\bin\flutter.bat"
    }
} catch {}

$ApiBaseUrl = ""
if ($env:API_BASE_URL) {
    $ApiBaseUrl = $env:API_BASE_URL.Trim()
} elseif ($env:MOBILE_API_BASE_URL) {
    $ApiBaseUrl = $env:MOBILE_API_BASE_URL.Trim()
}
$ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "[BUILD] Compiling Flutter Web Super App Sandbox (local fallback)" -ForegroundColor Cyan
Write-Host " Flutter Executable : $FlutterBin" -ForegroundColor Cyan
Write-Host " Working Directory  : $MobileAppDir" -ForegroundColor Cyan
if ($ApiBaseUrl) {
    Write-Host " API Base URL       : $ApiBaseUrl" -ForegroundColor Cyan
}
Write-Host "=========================================" -ForegroundColor Cyan

Set-Location $MobileAppDir
Write-Host "Resolving Flutter dependencies..." -ForegroundColor Yellow
& $FlutterBin pub get
if ($LASTEXITCODE -ne 0) {
    Write-Error "Flutter dependencies resolution failed (exit code: $LASTEXITCODE)!"
    exit 1
}

$buildArgs = @(
    "build", "web",
    "--base-href", "/superapp-sandbox/",
    "--release",
    "--no-tree-shake-icons",
    "--dart-define=SUPERAPP_BUILD=debug"
)
if ($ApiBaseUrl) {
    $buildArgs += "--dart-define=API_BASE_URL=$ApiBaseUrl"
    if ($ApiBaseUrl.StartsWith("http://")) {
        $buildArgs += "--dart-define=ALLOW_CLEARTEXT=true"
    }
}

Write-Host "Running: flutter $($buildArgs -join ' ')" -ForegroundColor Yellow
& $FlutterBin @buildArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "Flutter web build failed!"
    exit 1
}

Write-Host "[SUCCESS] Local build written to $MobileAppDir\build\web" -ForegroundColor Green
Write-Host "The Backoffice preview serves the latest build published to Nexus by Jenkins." -ForegroundColor Green
