# Script de Reinício do Launcher - Mestre do PC V10/V11
# Para as instâncias antigas e inicia uma nova

Write-Host "🔄 Reiniciando o Launcher do Mestre do PC..." -ForegroundColor Cyan

# Para processos do launcher Node.js
Write-Host "⏹️  Parando launcher Node.js..." -ForegroundColor Yellow
$nodeProcs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*launcher.js*' }
if ($nodeProcs) {
    $nodeProcs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

# Para processos do launcher PowerShell
Write-Host "⏹️  Parando launcher PowerShell..." -ForegroundColor Yellow
$psProcs = Get-Process | Where-Object { $_.ProcessName -like '*MestreDoPC*' }
if ($psProcs) {
    $psProcs | Stop-Process -Force -ErrorAction SilentlyContinue
}

Start-Sleep -Seconds 2

# Verifica se ainda há processos
$remainingNode = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*launcher.js*' }
$remainingPs = Get-Process | Where-Object { $_.ProcessName -like '*MestreDoPC*' }

if ($remainingNode -or $remainingPs) {
    Write-Host "⚠️  Alguns processos ainda estão em execução. Tentando forçar..." -ForegroundColor Yellow
    if ($remainingNode) {
        $remainingNode | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    if ($remainingPs) {
        $remainingPs | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 2
}

Write-Host "✅ Processos antigos encerrados." -ForegroundColor Green

# Inicia o novo launcher (Node.js)
Write-Host "🚀 Iniciando novo launcher (Node.js)..." -ForegroundColor Cyan
$projectRoot = Split-Path -Parent $PSScriptRoot
$v10Dir = Join-Path $projectRoot "v10"
Start-Process powershell -ArgumentList "-NoProfile -WindowStyle Hidden -Command `"cd '$v10Dir'; npm start`""

Start-Sleep -Seconds 3

# Verifica se o launcher está rodando
$checking = $true
$attempts = 0
$maxAttempts = 10

while ($checking -and $attempts -lt $maxAttempts) {
    Start-Sleep -Seconds 1
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:7777/" -TimeoutSec 2 -UseBasicParsing
        if ($response.StatusCode -eq 200) {
            $checking = $false
            Write-Host "✅ Launcher iniciado com sucesso!" -ForegroundColor Green
            Write-Host "🌐 Acesse: http://127.0.0.1:7777/" -ForegroundColor Cyan
        }
    } catch {
        $attempts++
        Write-Host "⏳ Aguardando launcher... ($attempts/$maxAttempts)" -ForegroundColor Yellow
    }
}

if ($checking) {
    Write-Host "❌ Launcher não respondeu após $maxAttempts tentativas." -ForegroundColor Red
    Write-Host "📝 Verifique os logs em: $v10Dir\" -ForegroundColor Yellow
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUBXqzY4KT3Z8Hb5lFJxkAv2T9
# w12gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUaON4IJybfTYnkUk7u5Ne2hYxyy4wDQYJKoZI
# hvcNAQEBBQAEggEAc+fc/w7Dgf104KeSt1Rjmf7XFONeX8fJRdrnNtgaQvB24zZW
# I9HPCXQ8q9gS7yrZxmh/XrdfGINhrwe0My49qy/d9fgG9F7/fEEL6URhyFmHzONk
# /aS6d1GliTEWpIcfIsI+lUV+o1xIykF13WXUG0u3SAbc00kgA5f8hoA3KSdBdq01
# g/Kl3c/A8xf9IYYJRp7NJMjuKqdd93C/AXSEKc1WV4Gi4slT5nsfU/KDYt+318Cb
# Q9h3xZmJM+ehuRqmx6lMM5IV4JoYCHvq6Dla/9QpZ4NfToMBdKhH1bYkaAmYg/KU
# Z2IUltBPbnKWwAgVmxJO1gGo1Gq+eDWBcA9emA==
# SIG # End signature block
