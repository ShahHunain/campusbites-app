<#
  Demo: show that the CI pipeline BLOCKS insecure changes before they can reach any environment.

  Creates a branch from main with one deliberately bad change, pushes it, and prints the link to open a pull request.
  CI then fails and the "build" and "deploy" jobs never run, so nothing is published or deployed.

    .\scripts\demo\insecure-pr.ps1 -Kind secret       # a hard-coded API key   -> Gitleaks (and Semgrep) fail
    .\scripts\demo\insecure-pr.ps1 -Kind dependency   # lodash 4.17.20 (CVE-2021-23337, high) -> npm audit and Trivy fail

  After the demo: close the pull request on GitHub, then delete the branch:
    git push origin --delete demo/leaked-secret        (or demo/vulnerable-dependency)
    git branch -D demo/leaked-secret
  The key is random and fake: it unlocks nothing.
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet('secret', 'dependency')][string]$Kind
)
$ErrorActionPreference = 'Stop'
Set-Location (git rev-parse --show-toplevel)
if (git status --porcelain) { throw 'You have uncommitted changes. Commit or stash them first.' }
git fetch origin main
$start = git rev-parse --abbrev-ref HEAD

if ($Kind -eq 'secret') {
  $branch = 'demo/leaked-secret'
  git checkout -B $branch origin/main
  $chars = [char[]]'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $fake = -join (1..32 | ForEach-Object { $chars | Get-Random })
  $file = 'backend/src/payment-client.js'
  @"
// DEMO ONLY: a credential written into the source code. CI must refuse this change.
const paymentApiKey = '$fake';

module.exports = { paymentApiKey };
"@ | Set-Content -Encoding utf8 $file
  git add $file
  git commit -m 'Add payment client (demo: contains a hard-coded API key)'
} else {
  $branch = 'demo/vulnerable-dependency'
  git checkout -B $branch origin/main
  Push-Location backend
  npm install lodash@4.17.20 --save-exact --no-audit --no-fund
  Pop-Location
  git add backend/package.json backend/package-lock.json
  git commit -m 'Add lodash 4.17.20 (demo: known high-severity vulnerability)'
}

git push -u origin $branch --force
$repo = (git remote get-url origin) -replace '\.git$', '' -replace '^git@github\.com:', 'https://github.com/'
git checkout $start
Write-Host ''
Write-Host "Branch $branch pushed. Open the pull request here and watch CI fail:" -ForegroundColor Green
Write-Host "  $repo/compare/main...$branch`?expand=1"
