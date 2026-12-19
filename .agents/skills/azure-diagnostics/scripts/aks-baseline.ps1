<#
.SYNOPSIS
    Runs the read-only AKS cluster baseline diagnostic sweep and prints a single
    labeled digest instead of many raw command dumps.
.DESCRIPTION
    Gathers, in order:
      1. Cluster provisioning state          (az aks show)
      2. Node pool summary                   (az aks nodepool list)
      3. Recent Azure activity               (az monitor activity-log list)
      4. Node readiness                      (kubectl get nodes)
      5. Unhealthy pods across namespaces    (kubectl get pods -A; not Ready, bad status, or restarting)
      6. kube-system health                  (kubectl get pods -n kube-system)
      7. Recent warning events               (kubectl get events -A)
      8. Namespace pod overview (optional)   (kubectl get pods -n <namespace>)

    All steps are READ-ONLY. Each step is guarded so a single failure (for example,
    kubectl not authenticated) prints a note and the sweep continues.
.PARAMETER ResourceGroup
    Resource group containing the AKS cluster.
.PARAMETER Cluster
    AKS cluster name.
.PARAMETER Namespace
    Optional namespace for an extra pod overview.
.PARAMETER Subscription
    Optional Azure subscription id. Defaults to the current subscription.
.EXAMPLE
    .\aks-baseline.ps1 -ResourceGroup my-rg -Cluster my-cluster
.EXAMPLE
    .\aks-baseline.ps1 -ResourceGroup my-rg -Cluster my-cluster -Namespace payments
.NOTES
    Exit codes: 0 = completed, 1 = collection failure, 2 = invalid arguments.
#>
param(
    [Alias("g")][string]$ResourceGroup,
    [Alias("n")][string]$Cluster,
    [string]$Namespace,
    [string]$Subscription
)

function Show-Usage($exitCode) {
    Write-Host "Usage: .\aks-baseline.ps1 -ResourceGroup <resource-group> -Cluster <cluster> [-Namespace <ns>] [-Subscription <id>]"
    exit $exitCode
}

if (-not $ResourceGroup) {
    Write-Error "Missing required -ResourceGroup. Provide the resource group containing the AKS cluster."
    Show-Usage 2
}
if (-not $Cluster) {
    Write-Error "Missing required -Cluster. Provide the AKS cluster name."
    Show-Usage 2
}

$azSubArgs = @()
if ($Subscription) { $azSubArgs = @("--subscription", $Subscription) }
$collectionFailed = $false

function Write-Section($title) {
    Write-Host ""
    Write-Host "=============================================================="
    Write-Host "== $title"
    Write-Host "=============================================================="
}

function Invoke-Step($description, [scriptblock]$action) {
    try {
        & $action
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Could not gather: $description (command failed or unavailable)"
            $script:collectionFailed = $true
        }
    } catch {
        Write-Error "Could not gather: $description ($($_.Exception.Message))"
        $script:collectionFailed = $true
    }
}

Write-Host "AKS baseline diagnostic sweep (read-only)"
Write-Host "Resource group: $ResourceGroup"
Write-Host "Cluster:        $Cluster"
if ($Namespace) { Write-Host "Namespace:      $Namespace" }

# 1. Cluster provisioning state ------------------------------------------------
Write-Section "1. Cluster provisioning state"
Invoke-Step "cluster provisioning state" {
    az aks show -g $ResourceGroup -n $Cluster @azSubArgs `
        --query "{name:name, provisioningState:provisioningState, powerState:powerState.code, k8sVersion:currentKubernetesVersion, fqdn:fqdn}" `
        -o table
}

# 2. Node pool summary ---------------------------------------------------------
Write-Section "2. Node pool summary"
Invoke-Step "node pool summary" {
    az aks nodepool list -g $ResourceGroup --cluster-name $Cluster @azSubArgs `
        --query "[].{name:name, mode:mode, count:count, vmSize:vmSize, state:provisioningState, powerState:powerState.code, k8sVersion:orchestratorVersion}" `
        -o table
}

# 3. Recent Azure activity -----------------------------------------------------
Write-Section "3. Recent Azure activity (last 20 events)"
Invoke-Step "recent activity log" {
    az monitor activity-log list -g $ResourceGroup @azSubArgs `
        --max-events 20 `
        --query "[].{time:eventTimestamp, operation:operationName.value, status:status.value, resource:resourceId}" `
        -o table
}

# 4. Node readiness ------------------------------------------------------------
Write-Section "4. Node readiness"
Invoke-Step "node readiness" { kubectl get nodes -o wide }

# 5. Unhealthy pods ------------------------------------------------------------
# Filter on the READY and STATUS columns (not just pod phase) so container-level
# failures such as CrashLoopBackOff / ImagePullBackOff — which stay in phase
# "Running" — are caught. Terminal pods (Completed/Succeeded) are excluded so
# finished jobs are not falsely flagged.
Write-Section "5. Unhealthy pods (CrashLoopBackOff, not Ready, restarting, or bad status)"
$allPods = @(kubectl get pods -A -o wide 2>$null)
if ($LASTEXITCODE -ne 0) {
    Write-Error "Could not gather: pods across namespaces (command failed or unavailable)"
    $collectionFailed = $true
    $allPods = @()
}
if (-not $allPods) {
    Write-Host "  No pods reported (or cluster unreachable)."
} else {
    $header = $allPods[0]
    $unhealthy = foreach ($line in ($allPods | Select-Object -Skip 1)) {
        $cols = $line -split '\s+'
        if ($cols.Count -lt 5) { continue }
        $readyParts = $cols[2] -split '/'
        $status = $cols[3]
        $restarts = 0; [void][int]::TryParse($cols[4], [ref]$restarts)
        $terminalOk = ($status -eq 'Completed' -or $status -eq 'Succeeded')
        $notReady = ($status -eq 'Running' -and $readyParts.Count -eq 2 -and $readyParts[0] -ne $readyParts[1])
        $badStatus = ($status -ne 'Running' -and -not $terminalOk)
        $highRestarts = ((-not $terminalOk) -and $restarts -ge 5)
        if ($notReady -or $badStatus -or $highRestarts) { $line }
    }
    if ($unhealthy) {
        $header
        $unhealthy
    } else {
        Write-Host "  All pods are Running/Succeeded and Ready with low restart counts."
    }
}

# 6. kube-system health --------------------------------------------------------
Write-Section "6. kube-system health"
Invoke-Step "kube-system pods" { kubectl get pods -n kube-system -o wide }

# 7. Recent warning events -----------------------------------------------------
Write-Section "7. Recent warning events (last 40, sorted by time)"
Invoke-Step "warning events" {
    $events = kubectl get events -A --field-selector="type=Warning" --sort-by=.lastTimestamp 2>$null
    if ($events) { $events | Select-Object -Last 40 }
}

# 8. Namespace pod overview (optional) ----------------------------------------
if ($Namespace) {
    Write-Section "8. Pods in namespace '$Namespace'"
    Invoke-Step "pods in namespace $Namespace" { kubectl get pods -n $Namespace -o wide }
}

# Summary ----------------------------------------------------------------------
Write-Section "Summary"
Write-Host "Gathered the read-only AKS baseline for cluster '$Cluster' in resource group"
Write-Host "'$ResourceGroup': Azure-side cluster/node-pool state and recent activity, then"
Write-Host "Kubernetes-side node readiness, unhealthy pods, kube-system health, and recent"
Write-Host "warning events. Review the sections above for anomalies (non-Succeeded"
Write-Host "provisioning state, NotReady nodes, unhealthy or restarting pods, warning events)"
Write-Host "before deep-diving with 'kubectl describe' / 'kubectl logs' on a specific pod."
Write-Host ""
Write-Host "No changes were made to any resource."
if ($collectionFailed) { exit 1 }

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUGuvTgDeHRwcc6ivbcqZimlSB
# PbmgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUnOusmYrfvxEq4n3vKAeulWKZlyUwDQYJKoZI
# hvcNAQEBBQAEggEAfCRLRXGIIjWODQLvDJOdb0jpNOMEzSwZUlRsMuukh78c3BCK
# oO7QVbB2+PtIWV5qJc1LyhF7HNpLfq5k6XsPJfOaoNPxxNOuCP6mRGpaS63ryPzU
# AYZd8cHkrwzrJr2Weg46Cek3y3nqtlQkGfUu0iiMMPrFdN9qxRbaQp39Up3B4JMn
# bFckzYTSYeCqC5T5MjZu6najNm/oSCAy+yGt+g58j5tzjK2VBLevZ/Gbgupq4/bK
# G3alJK+2zxCIAKxciTta6loXnUdCqCLIxFcXSeEsYx/i1pqX37vFwgblC16OjywZ
# P1NnWT1nirCCP47VQdfGI0UFwSBxUL2AG4k1eA==
# SIG # End signature block
