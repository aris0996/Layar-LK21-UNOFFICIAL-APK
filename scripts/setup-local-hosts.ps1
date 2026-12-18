$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from PowerShell opened as Administrator.'
}

$hostsPath = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$lines = @(Get-Content -LiteralPath $hostsPath | Where-Object {
    $_ -notmatch '^\s*127\.0\.0\.1\s+tv1\.nontondrama\.vip(\s|$)'
})
if ($lines -notcontains '127.0.0.1 layar.nontondrama.vip') {
    $lines += '127.0.0.1 layar.nontondrama.vip'
}
Set-Content -LiteralPath $hostsPath -Value $lines -Encoding ascii
ipconfig /flushdns | Out-Null
Write-Host 'https://layar.nontondrama.vip is mapped to this computer.'
Write-Host 'The tv1.nontondrama.vip source mapping was removed so the API can reach its upstream site.'
