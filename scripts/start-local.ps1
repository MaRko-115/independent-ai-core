# Start Independent AI Core locally (Windows PowerShell)
# This script keeps the API token in this PowerShell process only.
# It does not publish the server or upload secrets.

$ErrorActionPreference = "Stop"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "Node.js is not installed. Install Node.js 22.5 or newer, then reopen PowerShell." -ForegroundColor Red
  exit 1
}

$versionText = (& node --version).Trim().TrimStart("v")
$versionParts = $versionText.Split(".")
$major = [int]$versionParts[0]
$minor = [int]$versionParts[1]
if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 5)) {
  Write-Host "Detected Node.js $versionText. This project requires Node.js 22.5 or newer." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path "package.json")) {
  Write-Host "Run this script from the independent-ai-core repository root." -ForegroundColor Red
  exit 1
}

if (-not $env:LOCAL_API_TOKEN) {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $env:LOCAL_API_TOKEN = [Convert]::ToBase64String($bytes)
  Write-Host "Created a temporary API token for this PowerShell session." -ForegroundColor Yellow
  Write-Host "It will not be saved to GitHub or a file. Restarting this session creates a new token."
}

Write-Host "Installing project dependencies..."
npm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Checking source syntax..."
npm run check
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Starting local API. Press Ctrl+C to stop."
npm run start:local
