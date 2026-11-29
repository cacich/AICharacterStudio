$ErrorActionPreference = 'Stop'
$studio = Split-Path $PSScriptRoot
Push-Location (Join-Path $PSScriptRoot 'ui')
try {
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'Unable to install UI dependencies' }
    & .\node_modules\.bin\vue-tsc.cmd --noEmit
    if ($LASTEXITCODE) { throw 'TypeScript check failed' }
    & npm.cmd run build
    if ($LASTEXITCODE) { throw 'Vue build failed' }
} finally { Pop-Location }
Push-Location (Join-Path $PSScriptRoot 'host')
try {
    & dotnet restore Studio.csproj --packages (Join-Path $PSScriptRoot 'packages')
    if ($LASTEXITCODE) { throw 'WebView2 restore failed' }
    & dotnet publish Studio.csproj -c Release --no-restore -o (Join-Path $studio 'Windows版')
    if ($LASTEXITCODE) { throw 'Windows build failed' }
} finally { Pop-Location }

