$opsPath = Join-Path $PSScriptRoot 'allowed-operations.json'
$data = Get-Content $opsPath -Raw | ConvertFrom-Json

$fixes = 0
foreach ($op in $data.operations) {
  if ($op.id -eq 'drivers_com_problema' -or $op.id -eq 'verificar_drivers_problematicos') {
    Write-Output "=== CORRIGINDO: $($op.id) ==="
    
    # 1. Get-WmiObject -> Get-CimInstance
    $oldCmd = $op.command
    $op.command = $op.command -replace 'Get-WmiObject', 'Get-CimInstance'
    Write-Output "  Comando:"
    Write-Output "    ANTES: $oldCmd"
    Write-Output "    DEPOIS: $($op.command)"
    
    # 2. Categoria: Backup -> Drivers
    $oldCat = $op.category
    $op.category = 'Drivers'
    Write-Output "  Categoria: $oldCat -> Drivers"
    
    # 3. Destructive: True -> False (é apenas leitura)
    $oldDest = $op.destructive
    $op.destructive = $false
    Write-Output "  Destructive: $oldDest -> False"
    Write-Output ""
    $fixes++
  }
}

if ($fixes -gt 0) {
  $data | ConvertTo-Json -Depth 10 | Set-Content $opsPath -Encoding UTF8
  Write-Output "✅ $fixes operacoes corrigidas e salvas em allowed-operations.json"
} else {
  Write-Output "❌ Nenhuma operacao encontrada para corrigir"
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUQMg5HFN5eNYc6w29lQL6tUUY
# ppOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU6sWC9zE+5plztu9rj802ZZ6tJS0wDQYJKoZI
# hvcNAQEBBQAEggEAa7i6jQmoYBI42hUMZIrBFQb1DY1sGLVDUKewDGpsXTj0xjXD
# kHHxZfiCPh/hyjLO8At4VJ6JJgAzeEkAG8ICD/+5zQkal7FMrgAjGLr8EupHI4Oo
# CZA7Pf8UCjg2G8yDElI2HYsa+UHDZkNwmDjXmC4rKPKpZrPHINbG5pHN/O5GHW3X
# PPZ1PQfsUq4C6Sq3j2whifSu7Akn6zZUU9ejtK8XMVJgPfrFUFvA62+VR1vlinsi
# X6uBH7op2aLv5oh2A5VV46LgudGWRvwesnDP8K0l3Kt/6me+DbFapM3yJrRvHMT1
# 6aNIowiAZwDVVZDJgCbjM6SftG8mx00FlGAU3g==
# SIG # End signature block
