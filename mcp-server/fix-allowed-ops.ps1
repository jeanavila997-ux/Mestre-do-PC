$file = Join-Path $PSScriptRoot '..\v10\allowed-operations.json'
$data = Get-Content $file | ConvertFrom-Json

$newOps = @(
  @{ id = 'consultar_fonte_oficial_gov'; title = 'Consultar Fonte Oficial Gov'; category = 'Pesquisa'; destructive = $false; command = 'Write-Host "Consulta a fontes oficiais gov.br"' },
  @{ id = 'extrair_evidencia_de_pdf_local'; title = 'Extrair Evidência de PDF Local'; category = 'Pesquisa'; destructive = $false; command = 'Write-Host "Extração de evidência de PDF local"' },
  @{ id = 'simular_cenario_economico'; title = 'Simular Cenário Econômico'; category = 'Análise'; destructive = $false; command = 'Write-Host "Simulação de cenário econômico"' },
  @{ id = 'congelar_tabela_final'; title = 'Congelar Tabela Final'; category = 'Dados'; destructive = $true; command = 'Write-Host "Congelamento de tabela final"' },
  @{ id = 'gerar_snapshot_git'; title = 'Gerar Snapshot Git'; category = 'Git'; destructive = $false; command = 'Write-Host "Geração de snapshot git"' }
)

foreach ($op in $newOps) {
  if (-not ($data.operations | Where-Object { $_.id -eq $op.id })) {
    $data.operations += $op
    Write-Output ('Added: ' + $op.id)
  }
}

$data | ConvertTo-Json -Depth 10 | Set-Content $file -Encoding UTF8
Write-Output '✅ allowed-operations.json updated'

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUnH4ib7e1TnwSf+nPmhdCxEIR
# azugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU2IBfdEMWPrB0M4MbHfuJ3r64s6UwDQYJKoZI
# hvcNAQEBBQAEggEAKSxXJvJ4HTxWSr/Pe68EDYBykQ1lVx7fir6kViocBFiIuMvf
# mVa9pFnBo0XRJZMzLKUThCZHelgt+2i7kgtdp+QOZF5E/8n5ze52/7/nCZmEbbGj
# FMA3Zz9ME0+KGGgFyy4lRRXlwO9aTep1d51F+oKZl4k4ujayi6SR4vZApFH7r+2V
# 6Z8DpMpsoCCtbiFA/7bv0iYJm19x/JHkZ7rJb7uY34puY8baTmGi7fIH/yvXjc/K
# /04eg08KaTAXrLDA5LhJ0+uJfQnP7BsXdt1WCgo1CmPSbUtpSlhGMGB2Gwu3TMvI
# VOiJeZe+RvPrru2YNcGNlKK3Ki5tsHYobi8aCQ==
# SIG # End signature block
