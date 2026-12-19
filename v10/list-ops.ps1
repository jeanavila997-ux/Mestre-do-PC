$base = Split-Path -Parent $PSScriptRoot
$ops = Get-Content ($base + '\v10\allowed-operations.json') | ConvertFrom-Json

# Lista todas as operacoes por categoria
Write-Output '=== TODAS AS OPERACOES POR CATEGORIA ==='
$categories = $ops.operations | Group-Object category | Sort-Object Count -Descending
foreach ($c in $categories) {
  Write-Output ''
  Write-Output ('--- ' + $c.Name + ' (' + $c.Count + ') ---')
  foreach ($op in ($ops.operations | Where-Object { $_.category -eq $c.Name })) {
    Write-Output ('  ' + $op.id + ' | ' + $op.title + ' | destructive=' + $op.destructive)
  }
}

# Procura as ferramentas de IA
Write-Output ''
Write-Output '=== FERRAMENTAS DE IA ==='
$iaOps = $ops.operations | Where-Object { $_.id -match 'ia|perguntar|resolver|comparar|analisar|sugerir' }
foreach ($op in $iaOps) {
  Write-Output ('  ' + $op.id + ' | ' + $op.title)
}

# Procura as 5 novas V11.1
Write-Output ''
Write-Output '=== NOVAS V11.1 ==='
$newOps = $ops.operations | Where-Object { $_.id -match 'consultar_fonte|extrair_evidencia|simular_cenario|congelar_tabela|gerar_snapshot' }
foreach ($op in $newOps) {
  Write-Output ('  ' + $op.id + ' | ' + $op.title + ' | ' + $op.category)
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU5CttUnhFu6uFag0O7f4UKZQn
# Wr6gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUdYajoebSvohGH+XHPeDSJeEog3YwDQYJKoZI
# hvcNAQEBBQAEggEAcPoTmlEEXswmk+Sk4LlZll5iRcOzHie5kN/HsYvq0VWp5UbC
# wEH5lejiQQnz1kV6BwaqcB2+KnQPDdxSQZk5U5sBRyErNnkslQ6oeNGidvpTxPji
# dQ6dt1LlBO2saNqICQFdVIWbdA7yohWIe8yTAZnq1KMJreQs2l+JJ5yebajLLMsh
# myUSjtBCb/3bWEELtG7gIooHMM2qjFfJSiuau7SoJzJDoZ0gW0UKJGfMvgxzUqzr
# GNY0Lsgb8YLtxZIlGsMRxTw+1XfgTpt2oWN5MaxL53fc3PATZ/gRvVbY8w33p0nx
# M/Osj1+DOL/4pEzK1Jr37tj8/aDddtdzbymlvg==
# SIG # End signature block
