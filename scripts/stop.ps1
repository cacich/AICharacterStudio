$root=Split-Path $PSScriptRoot
& "$root/runtime/comfy-env/Scripts/python.exe" "$PSScriptRoot/studio-service.py" stop
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& "$root/runtime/comfy-env/Scripts/python.exe" "$PSScriptRoot/comfy-service.py" stop
exit $LASTEXITCODE
