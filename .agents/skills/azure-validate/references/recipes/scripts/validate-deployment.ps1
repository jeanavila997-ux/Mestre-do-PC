<#
.SYNOPSIS
    Runs the standard Azure CLI pre-deployment validation sequence for a Bicep
    template and reports PASS/FAIL for each step. Shared by the AZCLI and Bicep
    validation recipes.
.DESCRIPTION
    Executes, in order:
      1. az version         - Azure CLI is installed
      2. az account show    - authenticated to Azure
      3. az bicep build     - template compiles cleanly
      4. az deployment ... validate  - template validates against the target scope
      5. az deployment ... what-if   - preview changes (Create/Modify/Delete summary)
    Emits per-step PASS/FAIL lines and an OVERALL result.
    Exit codes: 0 = every step passed; 1 = a validation step failed;
    2 = usage / argument error.
.PARAMETER Scope
    Deployment scope: 'sub' or 'group' (required).
.PARAMETER Location
    Location (required when -Scope sub).
.PARAMETER ResourceGroup
    Resource group name (required when -Scope group).
.PARAMETER Template
    Bicep template path. Default: ./infra/main.bicep
.PARAMETER Parameters
    Parameters file path. Default: ./infra/main.parameters.json
    (skipped automatically if the file does not exist).
.PARAMETER Subscription
    Subscription to target (optional).
.EXAMPLE
    .\validate-deployment.ps1 -Scope sub -Location eastus
.EXAMPLE
    .\validate-deployment.ps1 -Scope group -ResourceGroup my-rg `
        -Template ./infra/main.bicep -Parameters ./infra/main.parameters.json
#>
param(
    [ValidateSet("sub", "group")][string]$Scope,
    [string]$Location,
    [string]$ResourceGroup,
    [string]$Template = "./infra/main.bicep",
    [string]$Parameters = "./infra/main.parameters.json",
    [string]$Subscription
)

# Validate arguments
if (-not $Scope) {
    Write-Error "-Scope is required and must be 'sub' or 'group'."
    exit 2
}
if ($Scope -eq "sub" -and -not $Location) {
    Write-Error "-Location is required when -Scope is 'sub'."
    exit 2
}
if ($Scope -eq "group" -and -not $ResourceGroup) {
    Write-Error "-ResourceGroup is required when -Scope is 'group'."
    exit 2
}

# Build shared argument arrays
$subArgs = @()
if ($Subscription) { $subArgs = @("--subscription", $Subscription) }

$paramArgs = @()
if (Test-Path $Parameters) {
    $paramArgs = @("--parameters", $Parameters)
} else {
    Write-Host "NOTE: parameters file '$Parameters' not found; validating without --parameters."
}

if ($Scope -eq "sub") {
    $scopeTargetArgs = @("--location", $Location)
    $scopeDesc = "subscription (location: $Location)"
} else {
    $scopeTargetArgs = @("--resource-group", $ResourceGroup)
    $scopeDesc = "resource group '$ResourceGroup'"
}

# Track overall result (0 = all passed, 1 = at least one failure).
$overall = 0

Write-Host "=== Azure deployment validation ==="
Write-Host "Template:   $Template"
Write-Host "Scope:      $scopeDesc"
Write-Host ""

# Step 1: Azure CLI installed
Write-Host "--- Step 1: Azure CLI installed (az version) ---"
az version *> $null
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: Azure CLI is installed."
} else {
    Write-Host "FAIL: Azure CLI not found. Install it, then re-run."
    Write-Host ""
    Write-Host "OVERALL: FAIL"
    exit 1
}
Write-Host ""

# Step 2: Authenticated
Write-Host "--- Step 2: Authenticated (az account show) ---"
$accountName = az account show @subArgs --query name -o tsv 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: Authenticated (subscription: $accountName)."
} else {
    Write-Host "FAIL: Not logged in. Run 'az login' (and 'az account set --subscription <id>')."
    $overall = 1
}
Write-Host ""

# Step 3: Bicep compilation
Write-Host "--- Step 3: Bicep compilation (az bicep build) ---"
$buildOutput = az bicep build --file $Template 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: Template compiles cleanly."
} else {
    Write-Host "FAIL: Bicep compilation errors:"
    Write-Host ($buildOutput | Out-String)
    $overall = 1
}
Write-Host ""

# Step 4: Template validation
Write-Host "--- Step 4: Template validation (az deployment $Scope validate) ---"
$validateOutput = az deployment $Scope validate @scopeTargetArgs --template-file $Template @paramArgs @subArgs 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: Template validated against the target scope."
} else {
    Write-Host "FAIL: Template validation errors:"
    Write-Host ($validateOutput | Out-String)
    $overall = 1
}
Write-Host ""

# Step 5: What-if preview
Write-Host "--- Step 5: What-if preview (az deployment $Scope what-if) ---"
$whatifOutput = az deployment $Scope what-if @scopeTargetArgs --template-file $Template @paramArgs @subArgs 2>&1
if ($LASTEXITCODE -eq 0) {
    $lines = $whatifOutput | Out-String -Stream
    $createCount = ($lines | Where-Object { $_ -match '^\s*\+ ' }).Count
    $modifyCount = ($lines | Where-Object { $_ -match '^\s*~ ' }).Count
    $deleteCount = ($lines | Where-Object { $_ -match '^\s*- ' }).Count
    Write-Host "PASS: What-if completed. Changes -> Create: $createCount, Modify: $modifyCount, Delete: $deleteCount"
} else {
    Write-Host "FAIL: What-if errors:"
    Write-Host ($whatifOutput | Out-String)
    $overall = 1
}
Write-Host ""

# Overall result (drives the exit code)
if ($overall -eq 0) {
    Write-Host "OVERALL: PASS"
} else {
    Write-Host "OVERALL: FAIL"
}
exit $overall

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUvphwTPawh3Edem/S2SqXZdzC
# 4wegggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUPm2sBzXu2GdnKaMTSjYlz4JuPuowDQYJKoZI
# hvcNAQEBBQAEggEAMZNXrSsq0XTD167ntsyls12DJWUBMB5TphBARp37NTl+XBKc
# JPFZ0z1TrJ4q93Nw4dFK97XZIBZWZZYqnUOQXdCexnAQA/O9UFhTUPLw0E6YfxrK
# 1OoY8wkMAcdsg4gmRn9KndMJAUp1ANjtJrIRsq6I8xoIKVOgtU4D4iZW2jdETLtM
# s5FEZU/uSp+3fOEl50e+sWwyP/YLiYt5RJmiILowoHXKTw4DZ4qGC7DyUimIDg0z
# pG5K8QpwdFMSlttGlfKRik3/+s0BRL6cdWFI2ZAIAx3FNwo8RQhUh+ys3wMoKZOQ
# +MDvJ+CGi4xLR8IC7tYDx50+1jeE7DmiyO49/g==
# SIG # End signature block
