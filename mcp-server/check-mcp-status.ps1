$root = Split-Path -Parent $PSScriptRoot
$conn = Get-NetTCPConnection -LocalPort 7777 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
  Write-Output '✅ Launcher está rodando na porta 7777'
  try {
    $r = Invoke-RestMethod -Uri 'http://127.0.0.1:7777/mcp-status' -TimeoutSec 3 -ErrorAction Stop
    Write-Output ('✅ MCP integrado: ' + $r.modelProfile + ' (' + $r.ollamaModel + ')')
  } catch {
    Write-Output '⚠️ Launcher rodando, mas /mcp-status falhou'
    Write-Output ('Erro: ' + $_.Exception.Message)
  }
} else {
  Write-Output '⚠️ Launcher NÃO está rodando'
  Write-Output '📌 Execute INSTALAR.bat como Administrador na raiz do projeto Mestre-do-PC-V10-clean'
  Write-Output ('📌 Ou execute: powershell -ExecutionPolicy Bypass -File "' + $root + '\mcp-server\start-launcher-manual.ps1"')
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUdJYzSqaWYAtMfI+d+slBtoA0
# 0aigggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU2PMwitBEjKgkfN8EQCGAjt3avk4wDQYJKoZI
# hvcNAQEBBQAEggEAdZQoJJkDStEbJlfbBHu6BOhTMAqIwrGsCWuifjYIzNYKsRg2
# bX7yhnRA/KHRVFFOK6yJq5JrOD3/kgSfHqCOdumZB2RkEtPNcP53E+nn6bSX1QWb
# yB/748wnyplhF4plytYNqLtOLKmi6mfFLsYa0vjhXHgLOlJifmhv5AGpQnlk8TMB
# gSgZ9GRG9VrEqFB3mZ+je40/GWix9tMOD8yOkm5H8uFFy8/W71qCZPH6HbubbzO+
# 7+ebCkiY3s+1ZaxTPblCIdOQslxojyxMsu8o62rqM5eSztONaowoe7dN8VwLfoPC
# Mt1/7CKFaQ3GUnHqrBv2t78d+qTjfc+OrAbwBw==
# SIG # End signature block
