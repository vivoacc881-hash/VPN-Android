$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

foreach ($tool in @("node", "npm", "cargo", "rustc")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool не найден. Установите Node.js LTS и Rust stable."
    }
}

$resourceDir = Join-Path $PSScriptRoot "src-tauri\resources"
New-Item -ItemType Directory -Force $resourceDir | Out-Null
$xrayPath = Join-Path $resourceDir "xray.exe"

if (-not (Test-Path $xrayPath)) {
    $release = Invoke-RestMethod "https://api.github.com/repos/XTLS/Xray-core/releases/latest"
    $asset = $release.assets | Where-Object { $_.name -match '(?i)windows-64\.zip$' } | Select-Object -First 1
    if (-not $asset) { throw "Не найден ZIP-архив Xray для Windows x64." }
    $zip = Join-Path $env:TEMP "happ-xray-windows.zip"
    $unpack = Join-Path $env:TEMP "happ-xray-unpack"
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip
    if (Test-Path $unpack) { Remove-Item $unpack -Recurse -Force }
    Expand-Archive $zip $unpack -Force
    $binary = Get-ChildItem $unpack -Filter "xray.exe" -Recurse | Select-Object -First 1
    if (-not $binary) { throw "В архиве не найден xray.exe." }
    Copy-Item $binary.FullName $xrayPath -Force
}
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install завершился с ошибкой." }
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw "Сборка Tauri завершилась с ошибкой." }
Get-ChildItem (Join-Path $PSScriptRoot "src-tauri\target\release\bundle\nsis") -Filter "*.exe"
