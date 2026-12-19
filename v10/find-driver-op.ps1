$opsPath = Join-Path $PSScriptRoot 'allowed-operations.json'
$data = Get-Content $opsPath -Raw | ConvertFrom-Json

# Procura a operacao de drivers com problema
$found = $false
foreach ($op in $data.operations) {
  if ($op.id -match 'driver' -and $op.id -match 'problema') {
    Write-Output "=== ANTES ==="
    Write-Output "  ID: $($op.id)"
    Write-Output "  Title: $($op.title)"
    Write-Output "  Category: $($op.category)"
    Write-Output "  Destructive: $($op.destructive)"
    Write-Output "  Command: $($op.command)"
    $found = $true
  }
}

if (-not $found) {
  Write-Output "Operacao nao encontrada por 'driver.*problema'. Listando todas com 'driver':"
  foreach ($op in $data.operations) {
    if ($op.id -match 'driver') {
      Write-Output "  ID: $($op.id) | Cat: $($op.category) | Dest: $($op.destructive)"
      Write-Output "    Command: $($op.command)"
    }
  }
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUEkKJQZHKLls7EFyGEdjD1Qy8
# ig6gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQULvMksYC2g6fKeNWVUPwTq6mCMPAwDQYJKoZI
# hvcNAQEBBQAEggEALkuSkm27vdXLi76BPQDKQmLZv6E14tPmWBW2AbRrkJYSKDku
# vgcoEYp+Ge46rC0SD2E3CS8feiPVtgh3ikKZo9almuzW6w1AdsWo3ySbJQ12PhCo
# By1Zb7xoU6czmqQvRIz6DaXU1RWmq0Gi6P5H0f9EEgakLJ/Hx6VZQ+2SKflTxGF1
# NOl7UiHSL5Mb7vbn1cX/39G+h5di5Zry540ZJuiqW7teDhshYOHvnS3K9JadpPok
# SgfSzdMQLx9tlKErMcbgcbw6OBqjN+MsM6hayVxx5f07WwR1wMn5gF7gCxzCnHe+
# JEGt2t/HIZeVzUjNn3Ka3C4A5cUeGeOskzFfCw==
# SIG # End signature block
