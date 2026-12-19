$azd = Get-Command azd -ErrorAction SilentlyContinue
if (-not $azd) {
    Write-Host "Azure Developer CLI (azd) is required. Install it from https://learn.microsoft.com/azure/developer/azure-developer-cli/install-azd, then rerun this script."
    exit 1
}

$env:AZURE_DEV_USER_AGENT = "microsoft_foundry_skill"

try {
    $extensionList = (& azd extension list --installed --output json) -join "`n"
    if ($LASTEXITCODE -ne 0) {
        throw "azd extension list failed with exit code $LASTEXITCODE."
    }
    $extensions = $extensionList | ConvertFrom-Json -ErrorAction Stop
} catch {
    Write-Error "Failed to list installed azd extensions: $_"
    exit 1
}

$foundryInstalled = @($extensions) | Where-Object { $_.id -eq "microsoft.foundry" } | Select-Object -First 1
if ($foundryInstalled) {
    Write-Host "Dependencies are ready: azd and the microsoft.foundry extension are ready."
    exit 0
}

Write-Host "microsoft.foundry is not installed. Installing it now..."
& azd extension install microsoft.foundry
$installExitCode = $LASTEXITCODE
if ($installExitCode -ne 0) {
    Write-Error "Failed to install the microsoft.foundry azd extension."
    exit $installExitCode
}

Write-Host "Dependencies are ready: azd and the microsoft.foundry extension are ready."
exit 0

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUqHWdQuiQE6D1n+x+X9dYG6SG
# D4+gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUhPPi63zPuQ7pr9I7HzejZE6+1UwwDQYJKoZI
# hvcNAQEBBQAEggEAjz07ePOWDXeee6eZtj1CXIQPWV1mKjtfyP2Ilg73pE7LKOrN
# oZsDu1QqI4NVsYEpXWkM5EHyfCRV8N0oyaEnrfPxCXfxHg54SlsTA+fkoMQngQbg
# btoTlAZwatqb0gLToJ0av31UMOlpHfFSnYE689kC/l4URkyxksjY7+OxZHBtl6/9
# Y153451GxBACpF9J/SA2sX7M+zfY58yfmbe4Pn9TW9Dus8v4hVUU+Gw/ZdByhEB1
# rZ1FrN/eAhZ5uDnjUR9szgq1Ff6XCgdTwGkGRgWqMNOgNmVaj542LjVdZmnzTsEH
# BYy87+3HGtqs6nteX/WLuP2U9I3iOjdW4mPisA==
# SIG # End signature block
