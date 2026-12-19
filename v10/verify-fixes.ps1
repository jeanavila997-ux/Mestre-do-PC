$opsPath = Join-Path $PSScriptRoot 'allowed-operations.json'
$data = Get-Content $opsPath -Raw | ConvertFrom-Json

# Verificar operacoes que podem ter sido marcadas como nao-destrutivas incorretamente
$checkIds = @(
  'desinstalar_atualizacao_especifica',
  'desativar_hibernacao_libera_espaco',
  'congelar_tabela_final',
  'desativar_telemetria_diagtrack',
  'desativar_cortana',
  'pausar_windows_update_35_dias'
)

foreach ($op in $data.operations) {
  if ($checkIds -contains $op.id) {
    Write-Output "=== $($op.id) ==="
    Write-Output "  Destructive: $($op.destructive)"
    Write-Output "  Command: $($op.command)"
    Write-Output ""
  }
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUBgeZnsQ2cT8O9GzbNHdnr4If
# YFigggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUEnOHrPIIrAFSU2rQiMl9jo99VbwwDQYJKoZI
# hvcNAQEBBQAEggEAnXKVrOsciNxmz2c5lOGHAKXIA9CD28wzkuaup7hleQ5M+vpY
# qGdeR28dzI5AxoH0kt8NtRum/0EmZmGUcl0KWuVgYMSfxe87P0Am1BeXPefY4Bs1
# A15aezQfE7TcmxWhk2vj1byNKTEFV+GSEaGL4l2KALJu1dmGOH795V3wY2Rpzek7
# 9qCRrUy5fgZMbpRIO9TinqPQZMz9n+St1fVUaSr8f3+JPoySKsI2qMkWsMuyvnZE
# Z+UJ5oeYt2gX6lOyk0CT1uI3TI6pO9skVFyOjA8xV++NsN8nmNoev4aig6y9JpqB
# hdwssyLlD4xKNCEMActthnOxkf+vLkVCGwzTVg==
# SIG # End signature block
