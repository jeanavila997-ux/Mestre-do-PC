cd C:\Users\Jeanc\Mestre-do-PC-V10-clean\v10
$lines = Get-Content index.html

$chatFunctions = @(
    'saveIaConversation',
    'restoreIaConversation',
    'clearIaConversation',
    'renderAttachments',
    'addAttachment',
    'removeAttachment',
    'clearAttachments',
    'attachContext',
    'onIAFileSelected',
    'attachImageFile',
    'onIAImageSelected',
    'resizeImageToDataUrl',
    'buildContextPrompt',
    'preloadModel',
    'openAI',
    'closeIA',
    'switchIATab',
    'checkOllama',
    'sendIA',
    'streamOllamaReply',
    'stopIA',
    'addIAMessageActions',
    'regenerateIA',
    'addIAMessage',
    'renderIAContent',
    'runIACmd',
    'scrollIAToBottom',
    'showOutput',
    'saveOutputHistory',
    'addOutputEntry',
    'renderOutputHistory',
    'copyOutputEntry',
    'clearOutputHistory',
    'sendOutputToIA',
    'saveOutputAsMemory',
    'downloadOutputReport',
    'downloadChatMarkdown',
    'downloadChatContext',
    'initMemoriesDb',
    'getAllMemories',
    'saveMemoryToDb',
    'deleteMemoryFromDb',
    'loadMemories',
    'renderMemoriesList',
    'renderActiveMemoryChips',
    'escapeHtml',
    'openMemoryEditor',
    'closeMemoryEditor',
    'saveMemory',
    'editMemory',
    'deleteMemory',
    'toggleActiveMemory'
)

foreach ($fn in $chatFunctions) {
    $found = $lines | Select-String -Pattern "function $fn\(" | Select-Object -First 1
    if ($found) {
        Write-Output ($fn + ' -> L' + $found.LineNumber)
    }
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUMEvGKG7Z5UrePuea3bwlAuCV
# H5mgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUXH+YQtK+J6Yli7TBNnjCKJat4X0wDQYJKoZI
# hvcNAQEBBQAEggEAE+BJxaa4aUSAtZFvl2qGg05p1Yv8pzrC5ZNi6CIFSm7gzjgc
# EyAUvZLlP/qQZ+A4ReBaHC29AMAlVZMXYxs3nGwa42F/zimPgixGyAkqsnm8t6T5
# MrmU3xXUhpFfmiAM5aX2zTdaofO7fnyMDsZM9E4HA02PBALfcgA570Z27XdbJE9t
# +NJcLp2bH36k1OfUyDGNv2Zz+qHs+Skalb7D2ttcorHD68aSL2aPVP3S7dBFd8f+
# Sg5+KyMd/2ixwmSqgU4hF0Rhe4u9ozBIqew211cF/yuHyXhTzGc559I8OZLymsjC
# g4EBYczYY3hsH/lJN8CwCZoqFnW9XakZQQ1wig==
# SIG # End signature block
