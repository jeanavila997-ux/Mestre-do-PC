$launcherDir = Join-Path $env:USERPROFILE 'Mestre-do-PC-V10-clean\v10'
$launcherScript = Join-Path $launcherDir 'launcher.js'

# Inicia o launcher em uma janela minimizada separada
Start-Process -FilePath 'node' -ArgumentList $launcherScript -WorkingDirectory $launcherDir -WindowStyle Minimized

Write-Output 'Aguardando o launcher iniciar...'
Start-Sleep -Seconds 3

# Tenta confirmar que subiu
try {
    $status = Invoke-WebRequest -Uri 'http://127.0.0.1:7777/status' -UseBasicParsing -TimeoutSec 5
    if ($status.StatusCode -eq 200) {
        Write-Output 'Launcher respondendo. Abrindo interface...'
    } else {
        Write-Output 'Launcher iniciado (status nao confirmado).'
    }
} catch {
    Write-Output 'Nao foi possivel confirmar o status, mas a interface sera aberta.'
}

# Abre o navegador padrao
Start-Process 'http://127.0.0.1:7777'

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUoA7IsH0EBFLnlaFo+q4eg5l4
# cUWgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUibprcQa6KHZDegNyxEWcyrINLnkwDQYJKoZI
# hvcNAQEBBQAEggEAaLNJRo0ymJR1GFBsXnTuVUJF6Nbu7IwG0/EmLrL1j/MWCYKp
# VrmTAHxLC9R1Y7KkHEJDWWhWqIQAR4y2sxdv7le/oTe1pYGmBeSkLsfBw+rj9w/G
# kffL9VvnslXAr9iu6h5zL1p+kdhGnjIVy/VdQNSmU99WSK9GWWKhq4Fnm2c1yk8i
# FML07wt3au1r3Y5YfcVOhd+fRZZruLQ5Su2heVjwP4xe7XMGDQWt/02r463oihaE
# JtAhbM2UmgRITWQkVA5nP7O3xgvYMkA3Do2Ux32TR1BEDB9q84sqVwJcWRa6Uy0a
# 0f3kLGH1aCX/h7niaTREoHOYXotJe7Z6X8AToQ==
# SIG # End signature block
