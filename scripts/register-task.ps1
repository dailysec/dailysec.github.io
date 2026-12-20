# Registers (or updates) the daily task for the current user. No admin rights needed.
[CmdletBinding(SupportsShouldProcess)]
param([string]$At = '08:00', [string]$TaskName = 'SecurityBriefing')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$run = Join-Path $PSScriptRoot 'run-daily.ps1'
Get-Command node | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules\fast-xml-parser'))) { throw "Run 'npm install' in $root first." }
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $ps -WorkingDirectory $root `
    -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$run`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
if ($PSCmdlet.ShouldProcess("$TaskName, daily at $At, $run", 'Register scheduled task')) {
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
    Get-ScheduledTaskInfo -TaskName $TaskName | Select-Object TaskName, NextRunTime
}
