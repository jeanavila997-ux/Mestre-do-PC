<#
.SYNOPSIS
  Watchdog em loop do launcher do Mestre do PC (:7777) — versão user-level.
.DESCRIPTION
  Loop infinito: probe /ping a cada 60 s. Vivo → silencioso. Morto/pendurado:
  encerra o dono node da porta (só node), sobe o launcher por
  mcp-server/start-launcher.ps1 (user-level, sem UAC) e registra o que fez em
  logs\watchdog.log. Só registra quando age ("silent when healthy").
  Iniciado pelo VBS na Pasta de Inicialização do usuário; instância única.
#>
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$logFile = Join-Path $repoRoot 'logs\watchdog.log'
$launcher = Join-Path (Join-Path $repoRoot 'mcp-server') 'start-launcher.ps1'
$psExe = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
if (-not $psExe) { $psExe = Join-Path $env:WINDIR 'System32WindowsPowerShell1.0powershell.exe' }

function Write-Watchdog([string] $Msg) {
  try { Add-Content -LiteralPath $logFile -Value ('{0} | {1}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $Msg) -Encoding utf8 } catch { }
}

# Instância única.
$dup = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*watchdog-loop.ps1*' -and $_.ProcessId -ne $PID }
if ($dup) { exit }

while ($true) {
  $vivo = $false
  try { Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec 8 | Out-Null; $vivo = $true } catch { }

  if (-not $vivo) {
    Write-Watchdog 'probe falhou - reanimando'
    try {
      $ouvinte = Get-NetTCPConnection -LocalPort 7777 -State Listen -ErrorAction SilentlyContinue
      foreach ($c in $ouvinte) {
        $dono = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
        if ($dono -and $dono.ProcessName -eq 'node') {
          Stop-Process -Id $dono.Id -Force -ErrorAction SilentlyContinue
        }
      }
      Start-Sleep -Seconds 2
      & $psExe -NoProfile -File $launcher
      $voltou = $false
      for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        try { $p = Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec 3; $voltou = $true; break } catch { }
      }
      if ($voltou) { Write-Watchdog ('reanimado (user-level) - PID ' + $p.pid) }
      else { Write-Watchdog 'FALHOU - launcher nao voltou em 30s (tentara de novo no proximo ciclo)' }
    } catch {
      Write-Watchdog ('erro ao reanimar: ' + $_.Exception.Message)
    }
  }
  Start-Sleep -Seconds 60
}
