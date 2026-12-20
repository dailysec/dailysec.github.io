# Decrypts the key saved by set-api-key.ps1 and writes it to stdout for src/ai.js only.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = 'Stop'
$secure = (Get-Content -LiteralPath $Path -Raw).Trim() | ConvertTo-SecureString
[Console]::Out.Write([Net.NetworkCredential]::new('', $secure).Password)
