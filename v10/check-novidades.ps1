$base = Split-Path -Parent $PSScriptRoot
Write-Output '=== Verificando arquivos referenciados ==='
Write-Output ('favicon.png: ' + (Test-Path ($base + '\favicon.png')))
Write-Output ('README-V11.md: ' + (Test-Path ($base + '\README-V11.md')))
Write-Output ('v10/index.html: ' + (Test-Path ($base + '\v10\index.html')))

# Conta operacoes reais
$ops = Get-Content ($base + '\v10\allowed-operations.json') | ConvertFrom-Json
Write-Output ''
Write-Output '=== allowed-operations.json ==='
Write-Output ('Total operacoes: ' + $ops.operations.Count)

# Conta por categoria
$categories = $ops.operations | Group-Object category
Write-Output 'Por categoria:'
foreach ($c in $categories) {
  Write-Output ('  ' + $c.Name + ': ' + $c.Count)
}

# Conta testes
$tests = Get-ChildItem ($base + '\mcp-server\test') -Filter '*.js' -ErrorAction SilentlyContinue
Write-Output ''
Write-Output ('Arquivos de teste: ' + ($tests | Measure-Object).Count)

# Verifica data atual
Write-Output ''
Write-Output ('Data atual: ' + (Get-Date).ToString('MMMM yyyy'))
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUhwIdrxCybVfcchUkrMpxXJHb
# PMygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU+zOR3GkU/HGxrjD7c3xj9q7245swDQYJKoZI
# hvcNAQEBBQAEggEAgmZeuygzJxrutfdKiWh648cFSuM9D/qfsmyQpH0Zp1VVLG7A
# NtbGxAK1Mr2GCsM/Wtl6wzFVoXpqTG3TfL5GTgc5NlUldiTh/0gGsWbGiZBikyFd
# xRH3iM3o7U5mSBjokmjIrrlBaI3opRh9jK/HScZjL9M+37wjmi9QUjAPktfX08Yr
# Hi83lKQSZIkSMwdQjZ7tIfcBEAHqGZ0KlRHj71kiuPmtbmL/zVqvjZ2Xyl/lTWKn
# 4+9v/Hk7UvMYkbsFa9yK9eUsBUaQqLKi1MK9lwcvOTSvnxXpS6eIAHwESLbqy7MN
# dqkpLoadC3dKZOemA0R0scYp4/rzuJ5CkMKYfw==
# SIG # End signature block
