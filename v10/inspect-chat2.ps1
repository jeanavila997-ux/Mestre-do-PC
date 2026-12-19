cd C:\Users\Jeanc\Mestre-do-PC-V10-clean\v10
$lines = Get-Content index.html

# Encontrar inicio e fim do CSS do chat
$chatCssStart = ($lines | Select-String -Pattern '\.ia-overlay \{ position: fixed' | Select-Object -First 1).LineNumber
$chatCssEnd = ($lines | Select-String -Pattern '/\* ===== Modal parâmetro' | Select-Object -First 1).LineNumber
Write-Output ('CSS chat: ' + $chatCssStart + ' - ' + ($chatCssEnd - 1))

# Encontrar inicio e fim do HTML do chat
$chatHtmlStart = ($lines | Select-String -Pattern '<div class="ia-overlay" id="iaOverlay"' | Select-Object -First 1).LineNumber
$chatHtmlEnd = ($lines | Select-String -Pattern '</div>\s*$' | Select-Object -Index ($chatHtmlStart) | Select-Object -First 1).LineNumber
# Melhor: procurar fechamento do modal
for ($i = $chatHtmlStart; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '</div>\s*</div>\s*<div class="toast"') {
        Write-Output ('HTML chat: ' + $chatHtmlStart + ' - ' + $i)
        break
    }
}

# Encontrar inicio e fim do JS do chat
$chatJsStart = ($lines | Select-String -Pattern 'function openAI\(\)' | Select-Object -First 1).LineNumber
$chatJsEnd = ($lines | Select-String -Pattern 'function toggleActiveMemory' | Select-Object -First 1).LineNumber
Write-Output ('JS chat start: ' + $chatJsStart)
Write-Output ('JS chat end (toggleActiveMemory): ' + $chatJsEnd)

# Mostrar contexto das linhas de transicao
for ($i = ($chatCssEnd - 3); $i -le ($chatCssEnd + 2); $i++) { Write-Output ('L' + ($i+1) + ': ' + $lines[$i].Trim()) }
Write-Output '--- HTML fim ---'
for ($i = ($chatHtmlStart + 55); $i -le ($chatHtmlStart + 65); $i++) { if ($i -lt $lines.Count) { Write-Output ('L' + ($i+1) + ': ' + $lines[$i].Trim()) } }

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUKahkSRDTVboyNTVJgId7odQk
# mwSgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUH9sKigvnAWQIrVSjs8CJXnGepZUwDQYJKoZI
# hvcNAQEBBQAEggEAqBBkDXblrxOzK9/OZqITuCRjP1M9fL+cANXsvYU5hTZo4deX
# DIqHHT5UkMHUexdG1kAN3QVrLBxo7wH+l8pK8v/iArerYgOZu/zeMG5UIGIMEQzI
# m2ZidLfHlVqqMVc1S1RKQKhNUr7YVd8EhUtOkbxrL8U8ui+6hw24VcDLUWVt8tt4
# MliHDayELrTqp3dED5BOJBZ2Y1VLyx2gu9RczF8yeDv9kSX+ShvAvuaJ8jOSomtf
# hLRrlBpD54Xk/Xaa9wtKinxBwwB/YNe7xOEvgbA9NuuU9n6C6E8kpDgnNr9SNih7
# hZr22k8rvdN9WRVo5H9ofoa3I3stMr4Exk5gDA==
# SIG # End signature block
