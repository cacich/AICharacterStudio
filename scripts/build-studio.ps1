$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$go="$root/runtime/go/bin/go.exe"
if (!(Test-Path $go)) {
    $archive="$root/runtime/go1.27.4.zip"
    & curl.exe -fsSL --retry 2 -o $archive https://go.dev/dl/go1.27.4.windows-amd64.zip
    if ($LASTEXITCODE -or (Get-FileHash $archive).Hash -ne '178ab98950ac69ab25069307dc6ade79f3816e414cce95b4da166a115cde1e7e') {throw 'Invalid Go archive'}
    & tar -xf $archive -C "$root/runtime"
    if ($LASTEXITCODE) {throw 'Go extraction failed'}
}
$env:GOPATH="$root/runtime/gopath"
$env:GOCACHE="$root/runtime/gocache"
Push-Location "$root/backend"
try {
    & $go build -o "$root/runtime/studio.exe" .
    if ($LASTEXITCODE) {throw 'Backend build failed'}
} finally { Pop-Location }
Push-Location "$root/desktop/ui"
try {
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) {throw 'npm ci failed'}
    & .\node_modules\.bin\vue-tsc.cmd --noEmit
    if ($LASTEXITCODE) {throw 'TypeScript check failed'}
    & npm.cmd run build
    if ($LASTEXITCODE) {throw 'Desktop UI build failed'}
} finally { Pop-Location }
# Studio serves Windows版/web at /desktop/, so a browser can open the UI without building the .NET shell.
$web="$root/Windows版/web"
if (Test-Path $web) { Remove-Item -Recurse -Force $web }
New-Item -ItemType Directory -Force $web | Out-Null
Copy-Item -Recurse "$root/desktop/ui/dist/*" $web

