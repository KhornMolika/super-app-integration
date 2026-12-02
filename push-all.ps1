<#
==============================================================================
 Multi-Remote Git Push Automation Script for Super App (PowerShell)
==============================================================================
 Automates: git add ., commit with message, Monorepo push, Frontend subtree (fintech), and Backend subtree (fintech-backend).
==============================================================================
#>

[CmdletBinding()]
param(
    [Parameter(Position=0)]
    [string]$SourceBranch,

    [Parameter(Position=1)]
    [string]$TargetBranch,

    [Parameter(Position=2)]
    [string]$RemoteOption,

    [Parameter(Position=3)]
    [string]$CommitMessage,

    [Parameter(Position=4)]
    [switch]$Yes,

    [Parameter(Position=5)]
    [switch]$SyncDevelopment
)

$ErrorActionPreference = "Continue"

Write-Host "======================================================" -ForegroundColor Cyan
Write-Host " Super App - Multi-Remote Push Automation" -ForegroundColor Cyan
Write-Host "======================================================`n" -ForegroundColor Cyan

# Check if inside git root and switch to toplevel
$null = git rev-parse --is-inside-work-tree 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] Not inside a Git repository!" -ForegroundColor Red
    exit 1
}

$gitRoot = (git rev-parse --show-toplevel).Trim()
Set-Location $gitRoot

$currentBranch = (git rev-parse --abbrev-ref HEAD).Trim()

# ==============================================================================
# 1. Check for Uncommitted Changes & Prompt to Commit (git add . && git commit)
# ==============================================================================
$statusChanges = git status --porcelain
if ($statusChanges) {
    Write-Host "Uncommitted changes detected:" -ForegroundColor Yellow
    git status --short
    Write-Host ""

    if (-not $CommitMessage) {
        $CommitMessage = Read-Host "Enter commit message (or leave blank to skip commit)"
    }

    if (-not [string]::IsNullOrWhiteSpace($CommitMessage)) {
        Write-Host "`n-> Running: git add ." -ForegroundColor Cyan
        git add .
        Write-Host "-> Running: git commit -m `"$CommitMessage`"" -ForegroundColor Cyan
        git commit -m "$CommitMessage"
        Write-Host "[OK] Changes staged and committed successfully!`n" -ForegroundColor Green
    } else {
        Write-Host "[INFO] Skipping commit. Proceeding with existing commits...`n" -ForegroundColor Yellow
    }
} else {
    Write-Host "[OK] Working directory clean (no uncommitted changes).`n" -ForegroundColor Green
}

# ==============================================================================
# 2. Select Source Branch
# ==============================================================================
$localBranches = (git for-each-ref --format="%(refname:short)" refs/heads/) | Where-Object { $_ -ne "" }

if (-not $localBranches) {
    Write-Host "[ERROR] No local branches found!" -ForegroundColor Red
    exit 1
}

if (-not $SourceBranch) {
    Write-Host "Select the local branch you want to push:" -ForegroundColor White
    $currentIndex = 1
    for ($i = 0; $i -lt $localBranches.Count; $i++) {
        $bName = $localBranches[$i]
        $num = $i + 1
        if ($bName -eq $currentBranch) {
            Write-Host "  [$num] $bName (current)" -ForegroundColor Cyan
            $currentIndex = $num
        } else {
            Write-Host "  [$num] $bName"
        }
    }

    $inputChoice = Read-Host "Enter number [Default: $currentIndex ($currentBranch)]"
    if ([string]::IsNullOrWhiteSpace($inputChoice)) {
        $inputChoice = $currentIndex
    }

    if ($inputChoice -as [int] -and [int]$inputChoice -ge 1 -and [int]$inputChoice -le $localBranches.Count) {
        $SourceBranch = $localBranches[[int]$inputChoice - 1]
    } elseif ($localBranches -contains $inputChoice) {
        $SourceBranch = $inputChoice
    } else {
        Write-Host "[WARN] Invalid selection. Defaulting to current branch: $currentBranch" -ForegroundColor Yellow
        $SourceBranch = $currentBranch
    }
}

Write-Host "`n[OK] Selected source branch: $SourceBranch" -ForegroundColor Green

# ==============================================================================
# 3. Select Target Branch on Remotes (Numbered Menu to Prevent Mis-typing)
# ==============================================================================
if (-not $TargetBranch) {
    Write-Host "Select target remote branch:" -ForegroundColor White
    Write-Host "  [1] Same as source branch ($SourceBranch) [Default]" -ForegroundColor Cyan
    Write-Host "  [2] development"
    Write-Host "  [3] main"
    Write-Host "  [4] Custom branch name"
    
    $tChoice = Read-Host "Enter choice [Default: 1 ($SourceBranch)]"
    if ([string]::IsNullOrWhiteSpace($tChoice)) {
        $tChoice = "1"
    }

    switch ($tChoice) {
        "1" { $TargetBranch = $SourceBranch }
        "2" { $TargetBranch = "development" }
        "3" { $TargetBranch = "main" }
        "4" {
            $custom = Read-Host "Enter custom target branch name"
            if ([string]::IsNullOrWhiteSpace($custom)) {
                $TargetBranch = $SourceBranch
            } else {
                $TargetBranch = $custom
            }
        }
        Default {
            if ($tChoice -eq $SourceBranch -or $tChoice -eq "development" -or $tChoice -eq "main") {
                $TargetBranch = $tChoice
            } else {
                $TargetBranch = $SourceBranch
            }
        }
    }
}

Write-Host "[OK] Target branch on remotes: $TargetBranch`n" -ForegroundColor Green

# ==============================================================================
# 4. Select Remotes
# ==============================================================================
if (-not $RemoteOption) {
    Write-Host "Select destination remote(s):" -ForegroundColor White
    Write-Host "  [1] All Remotes (origin + superapp-manager + superapp-backend + superapp-mobile) [Recommended]" -ForegroundColor Cyan
    Write-Host "  [2] GitLab All (superapp-manager Backoffice + superapp-backend Backend + superapp-mobile Mobile)"
    Write-Host "  [3] GitLab Mobile only (superapp-mobile -> super-app.git)"
    Write-Host "  [4] GitLab Backoffice only (superapp-manager -> super-app-manager.git)"
    Write-Host "  [5] GitLab Backend only (superapp-backend -> super-app.git)"
    Write-Host "  [6] GitHub Monorepo only (origin -> super-app-integration.git)"
    
    $userRemote = Read-Host "Enter choice [Default: 1]"
    if ([string]::IsNullOrWhiteSpace($userRemote)) {
        $RemoteOption = "1"
    } else {
        $RemoteOption = $userRemote
    }
}

# Summary confirmation
Write-Host "`n------------------------------------------------------" -ForegroundColor Yellow
Write-Host " Push Summary:" -ForegroundColor Yellow
Write-Host "  - Source Branch:   $SourceBranch" -ForegroundColor Cyan
Write-Host "  - Target Branch:   $TargetBranch" -ForegroundColor Cyan
switch ($RemoteOption) {
    "1" { Write-Host "  - Destinations:    origin (Monorepo), superapp-manager (Backoffice), superapp-backend (Backend), superapp-mobile (Mobile)" -ForegroundColor Green }
    "2" { Write-Host "  - Destinations:    superapp-manager (Backoffice), superapp-backend (Backend), superapp-mobile (Mobile)" -ForegroundColor Green }
    "3" { Write-Host "  - Destinations:    superapp-mobile (Mobile)" -ForegroundColor Green }
    "4" { Write-Host "  - Destinations:    superapp-manager (Backoffice)" -ForegroundColor Green }
    "5" { Write-Host "  - Destinations:    superapp-backend (Backend)" -ForegroundColor Green }
    "6" { Write-Host "  - Destinations:    origin (Monorepo)" -ForegroundColor Green }
    Default { Write-Host "[ERROR] Invalid remote choice!" -ForegroundColor Red; exit 1 }
}
Write-Host "------------------------------------------------------`n" -ForegroundColor Yellow

if (-not $Yes) {
    $confirm = Read-Host "Proceed with push? [Y/n]"
    if ($confirm -match "^[nN]") {
        Write-Host "Push cancelled." -ForegroundColor Yellow
        exit 0
    }
}

Write-Host ""

function Push-ToOrigin {
    Write-Host "[1/4] Pushing Monorepo to origin ($TargetBranch)..." -ForegroundColor Blue
    git push origin ("{0}:{1}" -f $SourceBranch, $TargetBranch)
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Monorepo successfully pushed to origin/$TargetBranch!`n" -ForegroundColor Green
        if ($SyncDevelopment -and $TargetBranch -ne 'development') {
            Write-Host "  -> Fast syncing origin/development..." -ForegroundColor Cyan
            git push origin ("{0}:development" -f $SourceBranch)
            if ($LASTEXITCODE -eq 0) {
                Write-Host "[OK] Synced origin/development!`n" -ForegroundColor Green
            }
        }
    } else {
        Write-Host "[ERROR] Failed to push to origin/$TargetBranch.`n" -ForegroundColor Red
    }
}

function Push-ToSuperAppManager {
    Write-Host "[2/4] Splitting and Pushing superapp_backoffice to superapp-manager ($TargetBranch)..." -ForegroundColor Blue
    Write-Host "  -> Computing subtree split for superapp_backoffice..." -ForegroundColor Cyan
    $rawCommit = git subtree split --prefix=superapp_backoffice "$SourceBranch" 2>$null
    $splitCommit = if ($rawCommit) { ([string]($rawCommit | Select-Object -Last 1)).Trim() } else { "" }
    if (-not $splitCommit) {
        Write-Host "[INFO] No new changes found in superapp_backoffice (already up to date).`n" -ForegroundColor Yellow
        return
    }
    Write-Host "  -> Split commit: $splitCommit" -ForegroundColor Cyan
    $refSpecs = @(("{0}:refs/heads/{1}" -f $splitCommit, $TargetBranch))
    if ($SyncDevelopment -and $TargetBranch -ne 'development') {
        $refSpecs += ("{0}:refs/heads/development" -f $splitCommit)
    }
    git push superapp-manager $refSpecs --force
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Backoffice successfully pushed to superapp-manager ($($refSpecs -join ', '))!`n" -ForegroundColor Green
    } else {
        Write-Host "[ERROR] Failed to push to superapp-manager ($TargetBranch).`n" -ForegroundColor Red
    }
}

function Push-ToSuperAppBackend {
    Write-Host "[3/4] Splitting and Pushing superapp_backend to superapp-backend ($TargetBranch)..." -ForegroundColor Blue
    Write-Host "  -> Computing subtree split for superapp_backend..." -ForegroundColor Cyan
    $rawCommit = git subtree split --prefix=superapp_backend "$SourceBranch" 2>$null
    $splitCommit = if ($rawCommit) { ([string]($rawCommit | Select-Object -Last 1)).Trim() } else { "" }
    if (-not $splitCommit) {
        Write-Host "[INFO] No new changes found in superapp_backend (already up to date).`n" -ForegroundColor Yellow
        return
    }
    Write-Host "  -> Split commit: $splitCommit" -ForegroundColor Cyan
    $refSpecs = @(("{0}:refs/heads/{1}" -f $splitCommit, $TargetBranch))
    if ($SyncDevelopment -and $TargetBranch -ne 'development') {
        $refSpecs += ("{0}:refs/heads/development" -f $splitCommit)
    }
    git push superapp-backend $refSpecs --force
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Backend successfully pushed to superapp-backend ($($refSpecs -join ', '))!`n" -ForegroundColor Green
    } else {
        Write-Host "[ERROR] Failed to push to superapp-backend ($TargetBranch).`n" -ForegroundColor Red
    }
}

function Push-ToSuperAppMobile {
    Write-Host "[4/4] Splitting and Pushing super-app to superapp-mobile ($TargetBranch)..." -ForegroundColor Blue
    Write-Host "  -> Computing subtree split for super-app..." -ForegroundColor Cyan
    $rawCommit = git subtree split --prefix=super-app "$SourceBranch" 2>$null
    $splitCommit = if ($rawCommit) { ([string]($rawCommit | Select-Object -Last 1)).Trim() } else { "" }
    if (-not $splitCommit) {
        Write-Host "[INFO] No new changes found in super-app (already up to date).`n" -ForegroundColor Yellow
        return
    }
    Write-Host "  -> Split commit: $splitCommit" -ForegroundColor Cyan
    $refSpecs = @(("{0}:refs/heads/{1}" -f $splitCommit, $TargetBranch))
    if ($SyncDevelopment -and $TargetBranch -ne 'development') {
        $refSpecs += ("{0}:refs/heads/development" -f $splitCommit)
    }
    git push superapp-mobile $refSpecs --force
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Mobile SuperApp successfully pushed to superapp-mobile ($($refSpecs -join ', '))!`n" -ForegroundColor Green
    } else {
        Write-Host "[ERROR] Failed to push to superapp-mobile ($TargetBranch).`n" -ForegroundColor Red
    }
}

switch ($RemoteOption) {
    "1" {
        Push-ToOrigin
        Push-ToSuperAppManager
        Push-ToSuperAppBackend
        Push-ToSuperAppMobile
    }
    "2" {
        Push-ToSuperAppManager
        Push-ToSuperAppBackend
        Push-ToSuperAppMobile
    }
    "3" {
        Push-ToSuperAppMobile
    }
    "4" {
        Push-ToSuperAppManager
    }
    "5" {
        Push-ToSuperAppBackend
    }
    "6" {
        Push-ToOrigin
    }
}

Write-Host "======================================================" -ForegroundColor Green
Write-Host " All selected operations completed!" -ForegroundColor Green
Write-Host "======================================================" -ForegroundColor Green
