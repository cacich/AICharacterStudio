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
Push-Location "$root/frontend"
try {
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) {throw 'npm ci failed'}
    & npm.cmd run build
    if ($LASTEXITCODE) {throw 'Frontend build failed'}
} finally { Pop-Location }

