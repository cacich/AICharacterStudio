$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
# Windows PowerShell 5.1 emits a JSON array from ConvertFrom-Json as one object; ForEach-Object unrolls it.
$items = @('models.json', 'official-loras.json', 'tagger.json' | ForEach-Object {
    Get-Content -Raw "$root/configs/$_" | ConvertFrom-Json | ForEach-Object { $_ }
})
foreach ($item in $items) {
    $target = Join-Path "$root/shared_models" $item.path
    if (Test-Path -LiteralPath $target) {
        if ((Get-FileHash -LiteralPath $target).Hash -ne $item.sha256) { throw "Hash mismatch: $target" }
        Write-Host "Verified $target"
        continue
    }
    if ($item.url -like 'https://civitai.com/*') {
        Write-Warning "AniFrame requires browser login. Save $target then rerun to verify."
        continue
    }
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    & curl.exe -fsS -L --retry 3 --connect-timeout 20 -C - -o "$target.partial" $item.url
    if ($LASTEXITCODE) { throw "Download failed for $($item.path): curl $LASTEXITCODE. Partial data retained." }
    if ((Get-FileHash -LiteralPath "$target.partial").Hash -ne $item.sha256) { throw "Invalid download: $target.partial" }
    Move-Item -LiteralPath "$target.partial" -Destination $target
    Write-Host "Verified $target"
}
