# Teste rápido da API de memórias
$testMemory = @{
    type = "note"
    title = "Teste de Memória"
    content = "Testando o sistema de memórias via API"
    metadata = @{
        tags = @("teste", "api")
        importance = 3
        source = "teste-powershell"
    }
}

try {
    $json = $testMemory | ConvertTo-Json -Depth 5 -Compress
    Write-Host "Enviando: $json" -ForegroundColor Cyan
    
    $response = Invoke-RestMethod -Uri 'http://127.0.0.1:7777/memories/create' -Method POST -ContentType 'application/json' -Body $json
    
    if ($response.success) {
        Write-Host "✅ Sucesso!" -ForegroundColor Green
        Write-Host "ID: $($response.memory.id)" -ForegroundColor Yellow
        Write-Host "Título: $($response.memory.title)" -ForegroundColor Yellow
    } else {
        Write-Host "❌ Erro: $($response.error)" -ForegroundColor Red
    }
} catch {
    Write-Host "❌ Erro na requisição: $_" -ForegroundColor Red
    Write-Host "Detalhes: $($_.Exception.Response.StatusCode)" -ForegroundColor Red
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU5iV/qoZHOqRw9oyBsq/PyDbN
# fCKgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUDTCCCIErp36KPD5kt1BOoJsvur0wDQYJKoZI
# hvcNAQEBBQAEggEAbsKOTmWsXNJre7RE18zyGRS7wKvst0GwMiHZiLVYQzCfXONx
# 8cXbQ+15ZZpOwJ4VcCyimeNKM0gf6TRg7co8YvzBfQq3G07uT08FyHFizeSMq+BM
# qeCo0yCwTTEQp98C5fN4nON5AM1Hq4isqC93iW32um0VPfrwYT9OEhLKKzQZ5JN2
# kpmNKM9HWlt68SiZm5z/3OHHkH/OCBT0c0j07kFgPXnVLqefemNftxHvUkT6JahY
# dvDQgn8WSkmq5pd76M/NjCgDrZSAB/eTROBmiUtz/UdZ6vCcxVgngEHqaH+FvIMY
# HRIqAJ5tOv7UUd30qMNaTJgbtDLMJ4rxGRy4mw==
# SIG # End signature block
