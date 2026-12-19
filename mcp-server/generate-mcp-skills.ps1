$allowedOpsPath = Join-Path $PSScriptRoot '..\v10\allowed-operations.json'
$outputPath = Join-Path $PSScriptRoot 'mcp-skills.json'

$data = Get-Content $allowedOpsPath | ConvertFrom-Json
$items = @()

foreach ($op in $data.operations) {
  $item = @{
    id = 'mcp__' + $op.id
    title = 'MCP: ' + $op.title
    category = 'skill'
    body = 'Ferramenta MCP: ' + $op.title + '

Categoria: ' + $op.category + '
Destructive: ' + $op.destructive + '

Comando: ' + $op.command
    tags = @('mcp', 'mestre-do-pc', $op.category.ToLower().Replace(' ', '-'))
    pinned = $false
    created = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    stats = @{ copies = 0; lastCopied = $null; views = 0 }
  }
  $items += $item
}

$export = @{
  version = 2
  exportedAt = [DateTimeOffset]::Now.ToString("o")
  source = 'Mestre do PC V10 - MCP Tools'
  stats = @{}
  items = $items
}

$export | ConvertTo-Json -Depth 10 | Set-Content $outputPath -Encoding UTF8
Write-Output ('✅ MCP skills geradas: ' + $items.Count + ' skills em ' + $outputPath)

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUhkIkwn6usnXYB4pQXLf/q5iL
# 10qgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUKjB93PpidKU1BhfRS5XMe554bHgwDQYJKoZI
# hvcNAQEBBQAEggEAvHnPfBNGiro0Pans9MieHFJ+Rn6/+6wwxi6h7DWMhqyB8Dxx
# mDK8llKPOGVk5GCL3t3pvz3bSK9yd+ZjGilZA0odsJudHUxL/oZmKBgNpG9W+JZJ
# sEm84e9gJkjTrfMok7wEIS+hPfQNHWZRQIE2O5eBf/s+Xai0BoZptu1bUIgfnove
# CTw50yDDiUdsuiWuuSurp0ls4gnUHZyRu+bhElwwE0gRNzJEB6xaCyRekr8H0kjR
# 5Y0G8oEcUFddJd2zdOCN7F4BSUMy22WwzA3eWGO/N48M8CQTJu+2YKXKORUczJLJ
# cAP4AU5riDHpIBGkfWSaMsqHD0LAyZoT1HMJ8w==
# SIG # End signature block
