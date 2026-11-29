$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$items = @(Get-Content -Raw "$root/configs/models.json" | ConvertFrom-Json) + @(Get-Content -Raw "$root/configs/official-loras.json" | ConvertFrom-Json)
$items += @(Get-Content -Raw "$root/configs/tagger.json" | ConvertFrom-Json)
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
