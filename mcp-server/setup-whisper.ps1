# Setup da integracao Whisper - Mestre do PC V11
# Cria o venv Python em %LOCALAPPDATA%\MestreDoPC\whisper-venv e instala faster-whisper.
# Executar: pwsh -NoProfile -File mcp-server\setup-whisper.ps1

$ErrorActionPreference = "Stop"
$venv = Join-Path $env:LOCALAPPDATA "MestreDoPC\whisper-venv"
$python = Join-Path $venv "Scripts\python.exe"

Write-Host "Setup do Whisper (faster-whisper) no Mestre do PC V11" -ForegroundColor Cyan

if (-not (Test-Path $python)) {
    Write-Host "1. Criando venv em $venv ..." -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path (Split-Path $venv) | Out-Null
    & py -3 -m venv $venv 2>$null
    if ($LASTEXITCODE -ne 0) { & python -m venv $venv }
} else {
    Write-Host "1. Venv ja existe: $venv" -ForegroundColor Green
}

Write-Host "2. Instalando dependencias (faster-whisper, sounddevice, soundfile, av<16)..." -ForegroundColor Yellow
& $python -m pip install --upgrade pip --quiet
& $python -m pip install faster-whisper sounddevice soundfile "av>=13,<16" --quiet

Write-Host "3. Verificando importacao..." -ForegroundColor Yellow
& $python -c "import faster_whisper, sounddevice, soundfile; print('ok')"

Write-Host ""
Write-Host "Pronto. O modelo (padrao: base) e baixado na primeira transcricao." -ForegroundColor Green
Write-Host "Teste: cd mcp-server; node test-audio-transcription.js" -ForegroundColor Cyan

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUxq9U0Ui85BwTZuoLRSQD4R31
# lJegggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUMMYL4yDgoUCAc+ExTt9o+xWgdY0wDQYJKoZI
# hvcNAQEBBQAEggEAwoUC85NeqgM97EgYeRXFkn3G1Y4y8g1aeGm3ez2WFfgHUZiG
# VPuPKKv3vS+1YNBlg3QRYfyj9aWBwjTnbdT8jYxg9ISOhtOozCay3UBJCYy3sar/
# Av8hzJalhXXl7S0apEl4kd0b46mVExw18zPf8YAy5dRyGX6W5KywiNJwqsunRMR7
# JC1PF7UX3/oiddOx5r/BkQ5JT0cT6pPy3ePwGbiWo2IGF3sZHgXjMLZIrR9HWqkF
# VgN+hXYdatTm7uM3S1y7nh9IKC3qhm79dqZejLaCdNH38xCectU+VL+JdE+Jhdqm
# fQEOVx/vcTYUAp4FL1J78feFV3+hH8Pqo1Gbqg==
# SIG # End signature block
