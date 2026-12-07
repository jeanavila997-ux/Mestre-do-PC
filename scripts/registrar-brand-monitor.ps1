#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Registra (ou remove) a tarefa diária do monitor de marca.
.DESCRIPTION
  Cria a tarefa MestreDoPC_BrandMonitor no Agendador do Windows, rodando como
  SYSTEM com privilégio máximo, diariamente às 09:00 (horário local).
  O wrapper grava o resultado em logs\brand-monitor.log.
.EXAMPLE
  pwsh scripts/registrar-brand-monitor.ps1
  pwsh scripts/registrar-brand-monitor.ps1 -Horario 07:30
  pwsh scripts/registrar-brand-monitor.ps1 -Remover
#>
param(
  [switch]$Remover,
  [string]$Horario = '09:00'
)

$ErrorActionPreference = 'Stop'
$taskName = 'MestreDoPC_BrandMonitor'

if ($Remover) {
  & schtasks.exe /Delete /F /TN $taskName 2>&1 | Out-Null
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    throw "Não foi possível remover a tarefa $taskName."
  }
  Write-Host "✅ Tarefa $taskName removida." -ForegroundColor Green
  exit 0
}

if ($Horario -notmatch '^\d{2}:\d{2}$') { throw "Horário inválido: $Horario (use HH:mm)." }

$wrapper = Join-Path $PSScriptRoot 'brand-monitor.ps1'
if (-not (Test-Path -LiteralPath $wrapper)) { throw "Wrapper não encontrado: $wrapper" }

$action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$wrapper`""
& schtasks.exe /Create /F /TN $taskName /TR $action /SC DAILY /ST $Horario /RU SYSTEM /RL HIGHEST 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "schtasks falhou com exit $LASTEXITCODE." }

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if (-not $task) { throw "schtasks criou mas a tarefa $taskName não apareceu." }

Write-Host "✅ Tarefa $taskName registrada para todos os dias às $Horario." -ForegroundColor Green
Write-Host "   Log: $(Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\brand-monitor.log')" -ForegroundColor Cyan
Write-Host "   Rodar agora: Start-ScheduledTask -TaskName $taskName" -ForegroundColor Cyan
Write-Host "   Remover: pwsh scripts/registrar-brand-monitor.ps1 -Remover" -ForegroundColor Cyan
