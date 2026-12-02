# scripts/build-sandbox.ps1
# Automates compiling Flutter Web for Super App and syncing to the Backoffice superapp-sandbox directory

$ErrorActionPreference = "Stop"

$ProjectRoot = $PSScriptRoot
while ($ProjectRoot -and -not (Test-Path (Join-Path $ProjectRoot "superapp_backoffice"))) {
    $parent = Split-Path -Parent $ProjectRoot
    if (-not $parent -or $parent -eq $ProjectRoot) { break }
    $ProjectRoot = $parent
}

$MobileAppDir = Join-Path $ProjectRoot "super-app"
if (-not (Test-Path $MobileAppDir)) {
    $MobileAppDir = Join-Path $ProjectRoot "superapp_mobile"
}

$BackofficeDir = Join-Path $ProjectRoot "superapp_backoffice"
if (-not (Test-Path $BackofficeDir)) {
    $BackofficeDir = Join-Path $ProjectRoot "dps_webapp_backoffice"
}

$SandboxDestDir = Join-Path $BackofficeDir "public/superapp-sandbox"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "[BUILD] Compiling Flutter Web Super App Sandbox ($MobileAppDir)" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

Set-Location $MobileAppDir
Write-Host "Running: flutter build web --base-href /superapp-sandbox/ --dart-define=SUPERAPP_BUILD=debug" -ForegroundColor Yellow
flutter build web --base-href /superapp-sandbox/ --dart-define=SUPERAPP_BUILD=debug

if ($LASTEXITCODE -ne 0) {
    Write-Error "Flutter web build failed!"
    exit 1
}

Write-Host "Syncing build artifacts to $SandboxDestDir..." -ForegroundColor Yellow
if (-not (Test-Path $SandboxDestDir)) {
    New-Item -ItemType Directory -Path $SandboxDestDir -Force | Out-Null
}
Copy-Item -Path "$MobileAppDir/build/web/*" -Destination $SandboxDestDir -Recurse -Force

Write-Host "[SUCCESS] Flutter Web Super App Sandbox compiled and synced successfully!" -ForegroundColor Green
