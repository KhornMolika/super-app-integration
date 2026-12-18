<#
.SYNOPSIS
    Split and push superapp_backend / superapp_backoffice subtrees directly to GitLab remotes
    and optionally fast-forward/merge into development.

.EXAMPLE
    .\scripts\push-gitlab.ps1
    .\scripts\push-gitlab.ps1 -Target backend
    .\scripts\push-gitlab.ps1 -SkipMerge
    .\scripts\push-gitlab.ps1 -IncludeOrigin
#>
[CmdletBinding()]
param(
    [ValidateSet('all', 'backend', 'frontend', 'manager')]
    [string]$Target = 'all',

    [string]$Branch = 'molika',

    [string]$MergeTo = 'development',

    [switch]$SkipMerge,

    [switch]$IncludeOrigin,

    [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $repoRoot

function Invoke-Git {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$GitArgs)
    $output = & git @GitArgs
    if ($LASTEXITCODE -ne 0) {
        throw "git $($GitArgs -join ' ') failed with exit code $LASTEXITCODE."
    }
    return $output
}

$startBranch = (Invoke-Git rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()

try {
    if (-not $AllowDirty) {
        & git diff --quiet
        $unstaged = $LASTEXITCODE
        & git diff --cached --quiet
        $staged = $LASTEXITCODE
        if ($unstaged -ne 0 -or $staged -ne 0) {
            throw "Working tree has uncommitted changes. Commit or stash first, or pass -AllowDirty."
        }
    }

    $targets = @()
    if ($Target -in @('all', 'backend')) {
        $targets += @{ Name = 'backend'; Prefix = 'superapp_backend'; Remote = 'superapp-backend' }
    }
    if ($Target -in @('all', 'frontend', 'manager')) {
        $targets += @{ Name = 'frontend'; Prefix = 'superapp_backoffice'; Remote = 'superapp-manager' }
    }

    foreach ($t in $targets) {
        $name = $t.Name
        $prefix = $t.Prefix
        $remote = $t.Remote
        $tmpBranch = "tmp-$name-merge-$(Get-Random)"

        Write-Host "==> [$name] Fetching $remote..." -ForegroundColor Cyan
        Invoke-Git fetch $remote | Out-Null

        Write-Host "==> [$name] Splitting subtree '$prefix'..." -ForegroundColor Cyan
        $splitSha = (Invoke-Git subtree split --prefix=$prefix HEAD | Select-Object -Last 1).Trim()
        if (-not $splitSha) {
            throw "Failed to obtain split SHA for $prefix."
        }

        Write-Host "==> [$name] Pushing $splitSha -> $remote/$Branch..." -ForegroundColor Green
        Invoke-Git push $remote "${splitSha}:refs/heads/$Branch"

        if (-not $SkipMerge -and $MergeTo) {
            Write-Host "==> [$name] Merging into $remote/$MergeTo..." -ForegroundColor Cyan
            try {
                Invoke-Git checkout -B $tmpBranch "$remote/$MergeTo" | Out-Null
                & git merge --ff-only $splitSha
                if ($LASTEXITCODE -ne 0) {
                    Write-Host "    Fast-forward not possible; creating merge commit..." -ForegroundColor Yellow
                    Invoke-Git merge --no-edit $splitSha
                }
                Invoke-Git push $remote "${tmpBranch}:refs/heads/$MergeTo"
            }
            finally {
                & git checkout $startBranch | Out-Null
                & git branch -D $tmpBranch 2>$null | Out-Null
            }
        }
    }

    if ($IncludeOrigin) {
        Write-Host "==> Pushing $Branch -> origin (GitHub)..." -ForegroundColor Cyan
        Invoke-Git push origin $Branch
    }

    Write-Host "Done." -ForegroundColor Green
}
finally {
    if ((& git rev-parse --abbrev-ref HEAD 2>$null) -ne $startBranch) {
        & git checkout $startBranch | Out-Null
    }
    Pop-Location
}
