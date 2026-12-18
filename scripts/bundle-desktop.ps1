$ErrorActionPreference = 'Stop'

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$bundleDir = Join-Path $root 'bundle\layar-desktop'
$guiRelease = Join-Path $root 'layar-gui\target\release'
$guiExe = Join-Path $guiRelease 'layar-gui.exe'

if (-not (Test-Path $guiExe)) {
    throw "layar-gui.exe tidak ditemukan di $guiExe. Jalankan 'cargo build --release --manifest-path layar-gui/Cargo.toml' terlebih dahulu."
}

$distDir = Join-Path $root 'dist'
if (-not (Test-Path (Join-Path $distDir 'index.js'))) {
    throw "dist/index.js tidak ditemukan. Jalankan 'npm.cmd run build' terlebih dahulu."
}

if (Test-Path $bundleDir) {
    Remove-Item -Path $bundleDir -Recurse -Force
}
New-Item -ItemType Directory -Path $bundleDir -Force | Out-Null

# 1. Rust GUI binary (+ WebView2Loader.dll if present)
Copy-Item -Path $guiExe -Destination (Join-Path $bundleDir 'layar-gui.exe') -Force
Get-ChildItem -Path $guiRelease -Filter '*.dll' -ErrorAction SilentlyContinue | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $bundleDir $_.Name) -Force
}

# 2. Bundled Node.js runtime
$nodeExe = (Get-Command node -ErrorAction Stop).Source
Copy-Item -Path $nodeExe -Destination (Join-Path $bundleDir 'node.exe') -Force

# 3. Backend dist, public UI, .cert, package.json, and .env
Copy-Item -Path $distDir -Destination (Join-Path $bundleDir 'dist') -Recurse -Force
Copy-Item -Path (Join-Path $root 'public') -Destination (Join-Path $bundleDir 'public') -Recurse -Force
Copy-Item -Path (Join-Path $root 'package.json') -Destination (Join-Path $bundleDir 'package.json') -Force

$certDir = Join-Path $root '.cert'
if (Test-Path $certDir) {
    $dstCert = Join-Path $bundleDir '.cert'
    New-Item -ItemType Directory -Path $dstCert -Force | Out-Null
    Copy-Item -Path (Join-Path $certDir '*.crt') -Destination $dstCert -Force -ErrorAction SilentlyContinue
    Copy-Item -Path (Join-Path $certDir '*.key') -Destination $dstCert -Force -ErrorAction SilentlyContinue
}

$setupScript = Join-Path $root 'scripts\setup-local-domain.ps1'
if (Test-Path $setupScript) {
    Copy-Item -Path $setupScript -Destination (Join-Path $bundleDir 'setup-local-domain.ps1') -Force
}

$envFile = Join-Path $root '.env'
$envExample = Join-Path $root '.env.example'
if (Test-Path $envFile) {
    Copy-Item -Path $envFile -Destination (Join-Path $bundleDir '.env') -Force
} elseif (Test-Path $envExample) {
    Copy-Item -Path $envExample -Destination (Join-Path $bundleDir '.env') -Force
}

# 4. Production node_modules (fast copy via robocopy)
$srcModules = Join-Path $root 'node_modules'
$dstModules = Join-Path $bundleDir 'node_modules'
New-Item -ItemType Directory -Path $dstModules -Force | Out-Null
$null = robocopy $srcModules $dstModules /E /NFL /NDL /NJH /NJS /NC /NS /NP
if ($LASTEXITCODE -ge 8) {
    throw "Gagal menyalin node_modules (robocopy exit code $LASTEXITCODE)"
}

Write-Host "Bundle selesai dibuat di: $bundleDir"
Get-ChildItem -Path $bundleDir | Select-Object Name, Length, PSIsContainer
