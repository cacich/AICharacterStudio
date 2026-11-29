$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot
Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,TotalVisibleMemorySize,FreePhysicalMemory | Format-List
Get-CimInstance Win32_PhysicalMemory | Select-Object Manufacturer,Capacity,Speed | Format-Table
Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,FreeSpace,Size | Format-Table
& nvidia-smi --query-gpu=name,driver_version,compute_cap,memory.total,memory.free,utilization.gpu --format=csv
foreach ($tool in 'python','git','node','npm.cmd','go','nvcc') {
    $command = Get-Command $tool -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { Write-Host "$tool $($command.Source)" } else { Write-Host "$tool missing from PATH" }
}
foreach ($envName in 'comfy-env','trainer-env') {
    $exe = "$root/runtime/$envName/Scripts/python.exe"
    if (Test-Path $exe) { & $exe -c "import sys,torch; print(sys.prefix,torch.__version__,torch.version.cuda,torch.cuda.is_available())" }
}
foreach ($item in (Get-Content -Raw "$root/configs/models.json" | ConvertFrom-Json)) {
    $file = Join-Path "$root/shared_models" $item.path
    Write-Host "$($item.path) present=$(Test-Path -LiteralPath $file)"
}
if (Test-Path "$root/runtime/go/bin/go.exe") { & "$root/runtime/go/bin/go.exe" version }

