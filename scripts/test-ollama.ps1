# Teste do Ollama - Chat IA
$uri = "http://127.0.0.1:11434/api/generate"
$body = @{
    model = "qwen2.5-coder:3b-instruct"
    prompt = "Olá, você está funcionando? Responda em português de forma breve."
    stream = $false
} | ConvertTo-Json -Compress

Write-Host "Testando Ollama..."
try {
    $response = Invoke-RestMethod -Uri $uri -Method POST -Body $body -ContentType 'application/json'
    Write-Host "Resposta do Ollama:"
    Write-Host $response.response
    Write-Host "`nStatus: SUCESSO"
}
catch {
    Write-Host "Erro: $_" -ForegroundColor Red
    Write-Host "Status: FALHA"
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU2ib6SpcmTHwfOomusCv5SW3N
# mgOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU4e3bztPVV/muNW7SCBIoetoAehowDQYJKoZI
# hvcNAQEBBQAEggEAB7kjQhdxlYZ9ilNzn7zWHs2yWxhc9iDU0nV+4CIwDBLNtHXK
# CXBeAGywx9PQHpd3JhgPbhMrJlu9I5FIOgRlK66OeUE7tzF4UVaDlUYPSFqEsg9n
# wN/VmNGEPz42SLjnp+rDc5w02G2VIkIDYFPIb2K6TCNxeTOQTLXsNH135YhNQPlW
# bGVD0Vi4mNR5bSZ1ibsI5WqQKxXErXVpybhiVkEVddsNy0wLGG5LCNEoy9TksYUm
# ktgZF9InrtHOquHaLdIhmeI5HgoAmZq+ucIsyivB+guzse6moQ6PJxMZIPtL5ICS
# UM7XCLLuGFUsSp6lpt8Ej1BPwggugPGi6/3yYw==
# SIG # End signature block
