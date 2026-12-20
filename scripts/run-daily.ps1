# Runs the briefing and writes logs\<date>.log. Retries when every source fails (e.g. no network yet).
param([int]$Attempts = 3, [int]$RetrySeconds = 600)
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs ((Get-Date -Format 'yyyy-MM-dd') + '.log')
$code = 1
for ($i = 1; $i -le $Attempts; $i++) {
    # cmd redirects raw bytes, so the UTF-8 output stays intact.
    cmd /c "(echo [%DATE% %TIME%] attempt $i & node -v & node src\index.js && node src\site.js) >> ""$log"" 2>&1"
    $code = $LASTEXITCODE
    if ($code -eq 0) { break }
    if ($i -lt $Attempts) { Start-Sleep -Seconds $RetrySeconds }
}
Get-ChildItem -LiteralPath $logs -Filter '????-??-??.log' | Where-Object LastWriteTime -lt (Get-Date).AddDays(-30) | Remove-Item
exit $code
