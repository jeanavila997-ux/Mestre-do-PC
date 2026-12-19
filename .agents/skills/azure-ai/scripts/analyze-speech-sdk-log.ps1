# Launch the local Speech SDK log analyzer (requires Node.js 22 or later).
# Exit codes: 0 = analysis written to stdout or --help, 1 = file/read/size error,
# 2 = usage/argument error, 3 = Node.js 22+ missing or too old (nothing is run or installed).
$nodeHelp = 'Install Node.js 22 or later (Windows: winget install --id OpenJS.NodeJS.LTS -e; macOS: brew install node), or use references/speech/without-node.md in this skill. Nothing was run, changed or installed.'
$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $node) {
    [Console]::Error.WriteLine('{"error":"NODE_REQUIRED","help":"Node.js 22 or later is required to run the Speech SDK log analyzer but was not found on PATH. ' + $nodeHelp + '"}')
    exit 3
}
$version = "$(& $node.Source --version 2>$null)".Trim()
$supported = ($LASTEXITCODE -eq 0) -and ($version -match '^v(\d+)\.[\d.]+$') -and ([int]$Matches[1] -ge 22)
if (-not $supported) {
    $found = if ($version -match '^v\d+\.[\d.]+$') { $version } else { 'an unrecognized version' }
    [Console]::Error.WriteLine('{"error":"NODE_VERSION_UNSUPPORTED","help":"Node.js 22 or later is required to run the Speech SDK log analyzer; found ' + $found + '. ' + $nodeHelp + '"}')
    exit 3
}

& $node.Source (Join-Path $PSScriptRoot 'analyze-speech-sdk-log.mjs') @args
if ($null -ne $LASTEXITCODE) {
    exit $LASTEXITCODE
}
exit 1

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUxNiddFjFEwn2Qjwhm/6/0hTV
# lsWgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU3Cy9qc1hj1KkKWHqe8LVnot9xKQwDQYJKoZI
# hvcNAQEBBQAEggEAlSBUSSzhWbzd8C2DphvkpYK1hyi8u7peMrFg2cRT7fcR1ZHr
# rubIVCIjL9aIpXf7BYfUzitBmKV3rfqFW1vnmwTB5h4SWvRaeOlW2r+rkrrFoRHB
# Kc2XOq2g+B62C7agjBnZWGC2hy8dQMgtG0RpVrumj7G+en94+5shewr8QgsMxBVa
# QRslBBOquPNlg/t7Bo0seNqsVKEu0QCfC7m8QyUlk3u7fdvdZi5+jXgIc6DMyPXR
# k7R3FHVIL9EnZRyaC2v62B0aT9zDHu2TkMIgRJ9jKpduIun0oIGIEje1ggz/C68s
# LV1UuJivuzkT5RTLgfZe9bonMMURMzBDvIXIqA==
# SIG # End signature block
