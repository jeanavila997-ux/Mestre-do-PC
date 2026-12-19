# Launcher primário do V10 é o Node.js (v10\launcher.js), não o PowerShell legado.
$launcherPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'v10\launcher.js'

if (-not (Test-Path $launcherPath)) {
  Write-Output ('❌ Launcher não encontrado: ' + $launcherPath)
  exit 1
}

# Inicia o launcher Node.js em background (janela oculta).
# Obs.: para elevação garantida, use a tarefa agendada MestreDoPC_Admin_Launcher.
$nodeExe = (Get-Command node).Source
$proc = Start-Process -FilePath $nodeExe -ArgumentList "`"$launcherPath`"" -WindowStyle Hidden -PassThru

Write-Output ('Launcher started in background (PID: ' + $proc.Id + ')')
Write-Output 'Waiting 5 seconds for launcher to initialize...'
Start-Sleep -Seconds 5

# Verifica se a porta 7777 está ouvindo
$conn = Get-NetTCPConnection -LocalPort 7777 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
  Write-Output '✅ Launcher is running on port 7777'
} else {
  Write-Output '❌ Launcher did not start on port 7777'
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUS0uy30r0ZFwE702oapCYDiZD
# vSygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUm34WL3Dor4AALL9np23shsZpiZwwDQYJKoZI
# hvcNAQEBBQAEggEAL2EJlmSnkEcnPO9Ngfpwc2AdklgA0mFew2o3dSuKTI6q9O25
# 0t7Eq8pRFHi2lOHzfe0rakPOoljArOJbfZPmeXmtgYki6XNFK584Y9I5oM5WFYyJ
# RpdBBD5MAPxtTdpgA0kV2ckfVJgWrRwO0hSlU6Vy+x1OO2SnJor2TKC5+I4GVNGC
# lAyFT6OkPHg0tctiJqN6u3C71yIR1VCG7g2tR0cyKUYTlu4vUjNq6eTBPvjQpl7a
# tgUygFLi62U/ksbzEPcCOqKzRdv4pHoTZ09LEBKRltxvebQJqTbkcs8ys3BTivqS
# f9Dw/s1SjUhyfZYHtNRQupJqJVv+fVG76Ju7DA==
# SIG # End signature block
