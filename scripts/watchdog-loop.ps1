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

function Write-Watchdog([string] $Msg) {
  try { Add-Content -LiteralPath $logFile -Value ('{0} | {1}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $Msg) -Encoding utf8 } catch { }
}

# Instância única.
$dup = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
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
      pwsh -NoProfile -File $launcher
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

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUwmbi7pStPQ8gUCsKyg4IcHMy
# XEqgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
# AQsFADAzMQ0wCwYDVQQKDARKZWFuMSIwIAYDVQQDDBlNZXN0cmUgZG8gUEMgQ29k
# ZSBTaWduaW5nMB4XDTI2MTIxOTEwMDEyNVoXDTMxMTIxOTEwMTEyNVowMzENMAsG
# A1UECgwESmVhbjEiMCAGA1UEAwwZTWVzdHJlIGRvIFBDIENvZGUgU2lnbmluZzCC
# ASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBANYFzqi4RNO/UcohTiCL29+t
# WaS4TMR4L7KFPD7NB8dCojoX2Sst/641Sy4lr9j+IYDyQZF+aXna0D5AyQYzH1mx
# cu3r8b5+U9kzi+9yABBiwliMqoUeCkPdQgsumwjj6/nxjtpa5U6e9+1Rf8WazmsB
# Q9GnXFT6imJODpVPEckUNKG+pJOV4FFuRQyy1jRPRLnaMW0SjXB5//tReTZphcsW
# 8Uq/lQeqPeCE2imih8RSV7U/qauVi7v5671coHC+POOH4e/0XXtAzH+kd4I/FOPi
# bd3h4iCvPSG+jp55bnai0qbyVnyPmtE+hdHr/zcWVlfosWmiXJ6FRY3Jrd+5IwEC
# AwEAAaNGMEQwDgYDVR0PAQH/BAQDAgeAMBMGA1UdJQQMMAoGCCsGAQUFBwMDMB0G
# A1UdDgQWBBTz2jGN2DQJiPrmYRwv0sy7DxdwPTANBgkqhkiG9w0BAQsFAAOCAQEA
# FvCCGeE1aSnXeiWIF0YyTZkHkq89NywsumM27It9BPEz5lHjaUkxh5TX2N3JM9TA
# BaDTIXh16iy48wVHUg11VF+HeWvU0+vh98lBdO/udMFRj6xO91ILMmnjHEJcZnm/
# PFInooaLlPSFt2cZiwTIgZ+pBjlzxfmZYFth7ypUbRj6IhZ6NQ9hk4VGVV9M0/T5
# rY3KczzLwpUx+7haCeWSB9HkvpkQ/juZc0NnoNPpR0IthMctOPlxhDdyquqG0Js2
# wjfcj8jJKBtx4uN2RayUGgNiXc5vIOUfwuNblM0lzea5WH6ORaTCj1Io5/wyOCZz
# Zu0nPFwfaoHN53XaYUz22DGCAegwggHkAgEBMEcwMzENMAsGA1UECgwESmVhbjEi
# MCAGA1UEAwwZTWVzdHJlIGRvIFBDIENvZGUgU2lnbmluZwIQHxpG7WSDvp5GQZR6
# fj3RijAJBgUrDgMCGgUAoHgwGAYKKwYBBAGCNwIBDDEKMAigAoAAoQKAADAZBgkq
# hkiG9w0BCQMxDAYKKwYBBAGCNwIBBDAcBgorBgEEAYI3AgELMQ4wDAYKKwYBBAGC
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU+kCQwZNeWMVhNMyNuehUhHG+8m8wDQYJKoZI
# hvcNAQEBBQAEggEAWGHSwjrWT/t3NyarHBI28EazUxc5RMJWeCdWvKrDY9rX2CFC
# OFunuhWhF5Q/x8ENKQS3D5LNrjFJdkcCndLM2un9bUM9DeYS9aq+o8yMUtlidUto
# 3xiDpyoQW4Iols32YC9U8B7ETC183h7x/SX9sQFveUkPhdhaEXRRPd82aX+oU+P+
# V/0AIX4dcsZOirRXYEejdcVoX6Fq/6w/B6ew9G8bLPC6JT+rJI8UyRmBInoMyIyt
# U+cVklMNZwqtrxCYSwK3K9Nv+lOUogAmdW6yODOuIAKHvXsB5VpJqmGt81jWrEDB
# nBlY5nRnmVX5UAFuq2MbldQX/TlKBJVTdtf44A==
# SIG # End signature block
