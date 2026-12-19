<#
.SYNOPSIS
    Checks Azure quota limits and current usage for a resource provider.
.DESCRIPTION
    Installs the quota CLI extension if needed, then queries quota limits and
    current usage in a single call. Returns a table with limit, usage, and
    available capacity for every quota (or a single quota when ResourceName is provided).
.PARAMETER ResourceProvider
    Azure resource provider namespace (e.g., "Microsoft.Compute", "Microsoft.Network").
.PARAMETER Region
    Azure region to check (e.g., "eastus", "westus2").
.PARAMETER ResourceName
    Quota resource name (e.g., "standardDSv3Family"). If omitted, returns all quotas.
.PARAMETER SubscriptionId
    Azure subscription ID. Defaults to the current subscription.
.EXAMPLE
    .\check-quota.ps1 -ResourceProvider Microsoft.Compute -Region eastus
    # Shows limit, usage, and available capacity for ALL compute quotas in eastus
.EXAMPLE
    .\check-quota.ps1 -ResourceProvider Microsoft.Compute -Region eastus -ResourceName standardDSv3Family
    # Shows limit, usage, and available capacity for the DSv3 VM family only
#>
param(
    [Parameter(Mandatory)][string]$ResourceProvider,
    [Parameter(Mandatory)][string]$Region,
    [string]$ResourceName,
    [string]$SubscriptionId
)

$ErrorActionPreference = "Stop"

# Ensure the quota extension is installed
$ext = az extension list --query "[?name=='quota'].name" -o tsv 2>$null
if (-not $ext) {
    Write-Host "Installing quota extension..."
    az extension add --name quota --yes 2>$null
}

# Resolve subscription
if (-not $SubscriptionId) {
    $SubscriptionId = az account show --query id -o tsv
}

$scope = "/subscriptions/$SubscriptionId/providers/$ResourceProvider/locations/$Region"

Write-Host "Checking quotas in scope $scope"

if ($ResourceName) {
    # Single-resource mode
    Write-Host "Quota for '$ResourceName' ($ResourceProvider, $Region):"
    Write-Host ""

    $limit = az quota show --resource-name $ResourceName --scope $scope -o json 2>$null | ConvertFrom-Json
    $usage = az quota usage show --resource-name $ResourceName --scope $scope -o json 2>$null | ConvertFrom-Json

    $limitValue = $limit.properties.limit.value
    $usageValue = $usage.properties.usages.value
    $available = $limitValue - $usageValue

    [PSCustomObject]@{
        Resource  = $ResourceName
        Region    = $Region
        Limit     = $limitValue
        Usage     = $usageValue
        Available = $available
    } | Format-Table -AutoSize
} else {
    # All-quotas mode: fetch limits and usage, join by name
    Write-Host "Quotas for $ResourceProvider in ${Region}:"
    Write-Host ""

    $quotas = az quota list --scope $scope -o json 2>$null | ConvertFrom-Json
    $usages = az quota usage list --scope $scope -o json 2>$null | ConvertFrom-Json

    $usageLookup = @{}
    foreach ($u in $usages) {
        $usageLookup[$u.name] = $u.properties.usages.value
    }

    $results = foreach ($q in $quotas) {
        $name = $q.name
        $limitValue = $q.properties.limit.value
        $usageValue = if ($usageLookup.ContainsKey($name)) { $usageLookup[$name] } else { 0 }
        $available = $limitValue - $usageValue
        [PSCustomObject]@{
            Resource  = $name
            Region    = $Region
            Limit     = $limitValue
            Usage     = $usageValue
            Available = $available
        }
    }

    $results | Format-Table -AutoSize
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUpyE3aqnoz8973p4f+TivYnRS
# bhSgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUSzTDQItq9WjtUjKmmYt+gcQvlGEwDQYJKoZI
# hvcNAQEBBQAEggEAKsKAtbxCbZvVCOGaAPc9RRp8pp5z5vlpcCxP7dyAJthYKfx9
# LmdOuBshw4YOO4vUIZ1Q6zJipFsNWqCYvGXhl2d28fG9XkvSmEoFqfXuu/6CMHB3
# 4g3UnOtaq6d5J+QVVtstAlaDQi2SCUNG9IXH0/NsQRTca6ZxUDgb/11gSk+/b2JA
# tg7WT7eC5XPX2JyXc2OUEE0z0O3raWtpwwwbyJNU39/zGXQxmb2NOvWiwYPRSMMi
# N11Ug09r7ixvFLHCGOqm2abiJyGCu3vcmoqzmL+DSpUsIOKUYYCkb0I/j0qofj9N
# B/4LEBiI/cg3SnxdUEFe64qWD2jedAdQBOccRw==
# SIG # End signature block
