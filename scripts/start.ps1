param([switch]$NoBrowser)
$root=Split-Path $PSScriptRoot
& "$root/runtime/comfy-env/Scripts/python.exe" "$PSScriptRoot/comfy-service.py" start
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& "$root/runtime/comfy-env/Scripts/python.exe" "$PSScriptRoot/studio-service.py" start
if ($LASTEXITCODE) {exit $LASTEXITCODE}
Write-Host 'AI Character Studio http://127.0.0.1:8190/desktop/'
if (!$NoBrowser) { Start-Process 'http://127.0.0.1:8190/desktop/' }

