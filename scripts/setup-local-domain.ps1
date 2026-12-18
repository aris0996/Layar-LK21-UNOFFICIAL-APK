$ErrorActionPreference = 'Stop'

# Self-elevate to Administrator if not already elevated
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Start-Process powershell -Verb RunAs -Wait -ArgumentList @(
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', "`"$PSCommandPath`""
    )
    exit $LASTEXITCODE
}

# 1. Configure Windows hosts entry for local domain
$hostsPath = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$lines = @(Get-Content -LiteralPath $hostsPath -ErrorAction SilentlyContinue | Where-Object {
    $_ -notmatch '^\s*127\.0\.0\.1\s+tv1\.nontondrama\.vip(\s|$)'
})
$hasMapping = $lines | Where-Object { $_ -match '^\s*127\.0\.0\.1\s+layar\.nontondrama\.vip(\s|$)' }
if (-not $hasMapping) {
    $lines += '127.0.0.1 layar.nontondrama.vip'
    Set-Content -LiteralPath $hostsPath -Value $lines -Encoding ascii
    ipconfig /flushdns | Out-Null
}

# 2. Trust local SSL certificate in Windows Root store
$baseDir = $PSScriptRoot
$certPath = Join-Path $baseDir '.cert\layar-local.crt'
if (-not (Test-Path $certPath)) {
    $certPath = Join-Path (Split-Path $baseDir -Parent) '.cert\layar-local.crt'
}

if (Test-Path $certPath) {
    Import-Certificate -FilePath $certPath -CertStoreLocation 'Cert:\LocalMachine\Root' | Out-Null
}
