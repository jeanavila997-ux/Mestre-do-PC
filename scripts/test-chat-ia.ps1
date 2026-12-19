# Teste do Chat com IA - Mestre do PC V10
Write-Host "=== Teste do Chat com IA ===" -ForegroundColor Cyan

# Teste 1: Ollama direto
Write-Host "`n1. Testando Ollama direto..." -ForegroundColor Yellow
$uriOllama = "http://127.0.0.1:11434/api/generate"
$bodyOllama = @{
    model = "qwen2.5-coder:3b-instruct"
    prompt = "Diga 'OLA' se estiver funcionando."
    stream = $false
} | ConvertTo-Json -Compress

try {
    $response = Invoke-RestMethod -Uri $uriOllama -Method POST -Body $bodyOllama -ContentType 'application/json'
    Write-Host "   Resposta: $($response.response)" -ForegroundColor Green
    Write-Host "   Status: OLLAMA OK" -ForegroundColor Green
} catch {
    Write-Host "   Erro: $_" -ForegroundColor Red
}

# Teste 2: Chat via Launcher (proxy)
Write-Host "`n2. Testando Chat via Launcher..." -ForegroundColor Yellow
$uriLauncher = "http://127.0.0.1:7777/ollama/chat"
$headers = @{
    "X-Mestre-Client" = "v10-web"
    "Content-Type" = "application/json"
}
$bodyLauncher = @{
    message = "Diga 'OLA CHAT' se estiver funcionando. Responda em 1 palavra."
    conversationId = $null
} | ConvertTo-Json -Compress

try {
    $response = Invoke-RestMethod -Uri $uriLauncher -Method POST -Headers $headers -Body $bodyLauncher
    Write-Host "   Resposta: $($response.output)" -ForegroundColor Green
    Write-Host "   Status: CHAT OK" -ForegroundColor Green
} catch {
    Write-Host "   Erro: $_" -ForegroundColor Red
    Write-Host "   Detalhe: O launcher pode estar offline ou requerer autenticacao" -ForegroundColor Yellow
}

Write-Host "`n=== Teste Concluido ===" -ForegroundColor Cyan

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUfODcP1GA2NAcHZhx3PoP43ts
# qAugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU3hBO7HJ6SyJgo6kmGiYL9JgveQAwDQYJKoZI
# hvcNAQEBBQAEggEAdC0IugzuEsg8WJ4uCtdH+JWvsqslhDByKN5Enp7EoYhWWANa
# 99zzvBigacjBevS+dFWCUS6xpvZvHWgtezDKYwFE/SrgUZZCSTRaUqvW2swpQOjj
# tsPPDd1L6BVtDmCl2v3uXbW3iSZXCp36Zs1TuDuJKitk1QrONlD8fww8go0lL8Zo
# zpV/wvA92SU/+TaSuRZRH8ymL9/qnKiMgR72K5hdSorREgQpuEvh+WdjGnOI5QJu
# t6pQvH+Z173cy26D4Int0sQcyo7mM6UNgaqbnP7inRu7M02FFiBS3sMbYsPt2tfc
# xNSUEqq7CykFbDhQW39aDArEKqntgqUzqdCSKQ==
# SIG # End signature block
