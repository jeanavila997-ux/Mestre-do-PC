<#
.SYNOPSIS
  Watchdog do launcher do Mestre do PC (:7777).

.DESCRIPTION
  Probe leve em http://127.0.0.1:7777/ping. Se responder, termina.
  Se nao responder (morto ou pendurado):
    1) se a porta tiver dono node.exe, encerra o dono (nunca mata outros processos);
    2) dispara a tarefa agendada MestreDoPC_Admin_Launcher;
    3) re-sonda ate 60 s e registra a linha do resultado em logs\watchdog.log.
  Desenhado para rodar como tarefa agendada SYSTEM de 5 em 5 minutos.
  Uso manual (pwsh): pwsh -NoProfile -File scripts\watchdog-launcher.ps1
#>
param(
  [int] $ProbeSegundos = 10
)

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$logFile = Join-Path $repoRoot 'logs\watchdog.log'
$Tarefa = 'MestreDoPC_Admin_Launcher'

function Write-Watchdog([string] $Resultado) {
  $linha = '{0} | {1}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $Resultado
  Write-Host $linha
  try { Add-Content -LiteralPath $logFile -Value $linha -Encoding utf8 } catch { }
}

# 1) Probe — vivo? nada a fazer.
$pingOk = $false
try { Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec $ProbeSegundos | Out-Null; $pingOk = $true } catch { }
if ($pingOk) { Write-Watchdog 'ok - launcher respondeu'; exit 0 }

# 2) Pendurado? Se a porta escuta e o dono e node.exe, encerra (a tarefa nao reergue sobre processo vivo).
$ouvinte = Get-NetTCPConnection -LocalPort 7777 -State Listen -ErrorAction SilentlyContinue
foreach ($c in $ouvinte) {
  $dono = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
  if ($dono -and $dono.ProcessName -eq 'node') {
    Stop-Process -Id $dono.Id -Force -ErrorAction SilentlyContinue
    Write-Watchdog ('node pendurado encerrado (PID {0})' -f $dono.Id)
  } elseif ($dono) {
    Write-Watchdog ('porta 7777 nao e node ({0} PID {1}); nao encerrei' -f $dono.ProcessName, $dono.Id)
  }
}
Start-Sleep -Seconds 2

# 3) Reanimar pela tarefa.
if (Get-ScheduledTask -TaskName $Tarefa -ErrorAction SilentlyContinue) {
  Start-ScheduledTask -TaskName $Tarefa
} else {
  Write-Watchdog 'Tarefa MestreDoPC_Admin_Launcher nao encontrada'
  exit 1
}

# 4) Confirmar em ate 60 s.
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 1
  try { $p = Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec 3; Write-Watchdog ('reanimado - PID ' + $p.pid); exit 0 } catch { }
}
Write-Watchdog 'FALHOU - launcher nao voltou em 60s'
exit 1

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU2z9WmFdCBem6jAMqJ1bV1kVl
# luugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUDmZRJOzcmuXzEvS/DwgOKtz59q4wDQYJKoZI
# hvcNAQEBBQAEggEAAQN336LrB5zacsb4B8DOTVD5O74lcfTJ36vo6ZFcjWa7ehol
# y5KZ9QzXbQIyoQ+mlPo6dpWETzv6YDiD/wD9A2X1dnhoi3JgiBJfLnbuF4MbQiRi
# IyF2RZtWZfdGZw0ZF2u2pNAQNKLpbrVfAF1FGJT1kmUWJ1Igd7OGW2L/S7rK7akr
# +GSpdd8ELG6q7Ae6zY+E5NXs8M2YJMTN1W9EtpudsKJ6kVZA/x35bhE7MhyRoYxp
# C/fQVS0akAZ/aO6krR8eRJC3fxT63w/+64YSIYiD9rz5G4ZQbCiLlUNDyx+ueGLD
# SNHQAb9OeNdh/+wIN2g91mB3b7Py2of5KEw9TQ==
# SIG # End signature block
