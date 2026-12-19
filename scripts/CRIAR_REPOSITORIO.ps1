$ErrorActionPreference = "Stop"
$Repo = "jeanavila997-ux/Mestre-do-PC-V10"

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  throw "GitHub CLI não encontrado. Instale com: winget install --id GitHub.cli"
}

gh auth status

gh repo create $Repo --public --description "Aplicativo local de diagnóstico e manutenção do Windows com interface V10, Ollama e MCP." --disable-wiki

git init
git branch -M main
git add .
git commit -m "chore: initialize clean Mestre do PC V10 repository"
git remote add origin "https://github.com/$Repo.git"
git push -u origin main

Write-Host "Repositório criado: https://github.com/$Repo" -ForegroundColor Green

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUk54AW/KvlMZw1o4dgUq0KJOB
# /F2gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUlFZlp0/MZ7eB2668ylN9rGjrV7IwDQYJKoZI
# hvcNAQEBBQAEggEAf+fjUC8na+667Q1Co/uFSaagjwhVrWiL8H5XD+Tz1Dn8ADhh
# Yk7bxhpkNsXAtsRksDhcNpcdhG33p6ZEkz28k7C9cdAGyBFbBvvEmSyj/XkuNte9
# lbBXFkKNuTXrJsLSy46w0rw9rduc8DP6dj4oJLxiLy1CmZF/eQerSWA1z6ce21Kn
# jrBORY947s51nmDRVb8gaIZ41/uP7Mz10mBSyR7KjwQmQmnzDK94MaP+K2BqBgnN
# DPOuYCks0oEYAet5JmXc0XJQDyB0Yp71uA1X47AWA5bQm14U5WTaI2Ijw7FveO0u
# rqM2QEsPZ1dGBO3byMHrIL3P+d4vuVLqdME7Ng==
# SIG # End signature block
