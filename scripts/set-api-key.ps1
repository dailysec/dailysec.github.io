# API 키를 현재 Windows 계정으로 암호화(DPAPI)해 저장합니다. 화면과 명령 기록에 키가 남지 않습니다.
$ErrorActionPreference = 'Stop'
$file = Join-Path (Split-Path $PSScriptRoot -Parent) 'data\api-key.txt'
$key = Read-Host 'Claude API 키를 붙여넣고 Enter를 누르세요 (입력은 *로 보입니다)' -AsSecureString
$plain = [Net.NetworkCredential]::new('', $key).Password.Trim()
if ($plain -notmatch '^sk-ant-\S{20,}$') { Write-Host '올바른 키 형식이 아닙니다(sk-ant-로 시작). 저장하지 않았습니다.'; exit 1 }
New-Item -ItemType Directory -Force (Split-Path $file -Parent) | Out-Null
ConvertTo-SecureString $plain -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $file -Encoding ascii
Write-Host '암호화해 저장했습니다. npm run brief 로 확인해 보세요.'
