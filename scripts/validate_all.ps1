# Validar JSON — usa caminho relativo ao diretório do projeto
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$opsFile = Join-Path $projectDir 'v10\allowed-operations.json'
try {
  $json = Get-Content $opsFile -Raw | ConvertFrom-Json
  $count = if ($json.operations) { $json.operations.Count } else { $json.Count }
  Write-Output "✅ JSON valido - operacoes: $count"
} catch {
  Write-Output "❌ JSON Erro: $($_.Exception.Message)"
}

# Validar HTML
$htmlFile = Join-Path $projectDir 'v10\index.html'
$content = Get-Content $htmlFile -Raw
if ($content -match 'chmod_644') {
  Write-Output "✅ chmod 644 encontrado no HTML"
}
if ($content -match 'chown user:group') {
  Write-Output "✅ chown user:group encontrado no HTML"
}
$chmodCount = ([regex]::Matches($content, 'chmod_')).Count
$chownCount = ([regex]::Matches($content, 'chown ')).Count
Write-Output "✅ Comandos chmod no HTML: $chmodCount"
Write-Output "✅ Comandos chown no HTML: $chownCount"

# Contar subcategorias de seguranca
$secStart = $content.IndexOf('cat_sec')
if ($secStart -ge 0) {
  $secEnd = $content.IndexOf('];', $secStart)
  $secSection = $content.Substring($secStart, $secEnd - $secStart)
  $subCount = ([regex]::Matches($secSection, 'label:')).Count
  Write-Output "✅ Subcategorias na categoria Seguranca: $subCount"
} else {
  Write-Output "⚠️ Categoria 'cat_sec' não encontrada no HTML"
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUSuDtYJPFljzb+Tn0WbiQLtUr
# MPygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUelfXqV0QzcV4JBUuCcbNj4UamlswDQYJKoZI
# hvcNAQEBBQAEggEApLCDLviJLEpJWO7TmLdYieGp26JzlEmYcrAOE1O1sa0+5IbE
# AGdXcJv3ot1rXl6Vg7GfmZkowV9wpIjh0rSrZFVhAmB9kAccICaM/2TCCM7NyzEJ
# fLP5Vs0SMJ8fk7A+Enob/nWaqGZeGebdrm8JA08eAxnz0bE57H9dWdSVwonTR9uo
# R3VX6YjGGJoRkaBvNlMwKmRbUWADJVzJrYoE7OK5a3Bky9bwJY1NpQjNFJePchDY
# buMp/e1IcV+lBIKJo/bwVIH3xoi9Gm3vU2hGnr7atSlq9qprAFHa59kfZbA/VsKZ
# XocR5xz+RaRZJoB/Hrn6DnoWNKs6iwpj6GefgQ==
# SIG # End signature block
