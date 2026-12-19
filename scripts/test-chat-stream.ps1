# Teste do Chat com IA - Formato Correto (messages array)
Write-Host "=== Teste do Chat Stream ===" -ForegroundColor Cyan

$uri = "http://127.0.0.1:7777/ollama/chat"
$headers = @{
    "X-Mestre-Client" = "v10-web"
    "Content-Type" = "application/json"
}

# Formato esperado: messages array (padrao Ollama Chat API)
$body = @{
    messages = @(
        @{
            role = "user"
            content = "Diga OLA se estiver funcionando"
        }
    )
    stream = $false
} | ConvertTo-Json -Depth 5 -Compress

Write-Host "Enviando requisicao..."
Write-Host "Body: $body"

try {
    $response = Invoke-RestMethod -Uri $uri -Method POST -Headers $headers -Body $body
    Write-Host "`nResposta:" -ForegroundColor Yellow
    Write-Host ($response | ConvertTo-Json -Depth 5)
    Write-Host "`nStatus: SUCESSO" -ForegroundColor Green
} catch {
    Write-Host "`nErro: $_" -ForegroundColor Red
    Write-Host "Status Code: $($_.Exception.Response.StatusCode)" -ForegroundColor Yellow
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUILyIZbV9BUFzN3TULRB0tO+h
# 236gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUqYJ6bUDy9SaTOvSWs5PgbNsPZZ8wDQYJKoZI
# hvcNAQEBBQAEggEAf3VBVesnQQujmtfgc8yRxgZRkrM7LRElmAOZCWTt+UWrZvYu
# lIv+t3tSf5p7WiNEnflSW8QT5OeIVeUfHuqIMvTVOMW+KYJg0nyR21hR7sz+EuCw
# DqynPRFLSG6uZPjb7pRBbgv33wJKTALqI+ccQCkv8ej93Hmpbog3Q0tJMQNWyXAf
# eM5NJDXd7wR7Op6phMNd2HGEGSuU3r7f+XUL8k5za5snOUWGnhCmnlDASD5092ho
# XgoFAu1KgduEBihrxIBYwIn7a3UYokHN2kOt6paeRfh24DoHXuRg2XXDprMWR5Uh
# PUkhea4cQ2RSR7SLfHETzDVOcTc75ySEAlPkbQ==
# SIG # End signature block
