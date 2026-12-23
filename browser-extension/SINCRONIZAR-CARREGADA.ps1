#Requires -Version 5.1
<#
.SYNOPSIS
  Sincroniza esta pasta (fonte oficial, em Programas\Mestre-do-PC) com a cópia
  que o Chrome/Edge já tem carregada via "Carregar sem compactação".

.DESCRIPTION
  Útil quando a extensão instalada aponta para outra pasta (ex.: Downloads).
  Copia só os arquivos de produção e, no destino, remove o campo "key" do
  manifest para preservar o ID já registrado no navegador (o ID de extensão
  unpacked sem "key" é derivado do caminho). Depois basta clicar em
  "Recarregar" na página de extensões.

  Sem -Destino, descobre o caminho lendo as preferências do Chrome/Edge e
  escolhendo a entrada unpacked cujo nome é "Mestre do PC - Integração".

.EXAMPLE
  pwsh -File .\SINCRONIZAR-CARREGADA.ps1
  pwsh -File .\SINCRONIZAR-CARREGADA.ps1 -Destino "C:\caminho\browser-extension"
#>
param([string]$Destino = "")

$ErrorActionPreference = 'Stop'
$fonte = $PSScriptRoot

function Find-RegisteredPaths {
  $perfis = @(
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data')
  ) | Where-Object { Test-Path $_ }

  $achados = @()
  foreach ($base in $perfis) {
    foreach ($arq in @('Secure Preferences', 'Preferences')) {
      foreach ($pref in Get-ChildItem -Path $base -Recurse -Depth 1 -Filter $arq -ErrorAction SilentlyContinue) {
        try { $json = Get-Content $pref.FullName -Raw | ConvertFrom-Json } catch { continue }
        $settings = $json.extensions.settings
        if (-not $settings) { continue }
        foreach ($prop in $settings.PSObject.Properties) {
          $v = $prop.Value
          if ($v.location -ne 4 -or -not $v.path) { continue }
          $nome = [string]$v.manifest.name
          $versao = [string]$v.manifest.version
          if (-not $nome) {
            # A entrada nem sempre guarda o manifest: lê da pasta no disco.
            $mf = Join-Path $v.path 'manifest.json'
            if (Test-Path $mf) {
              try { $m = Get-Content $mf -Raw | ConvertFrom-Json; $nome = [string]$m.name; $versao = [string]$m.version } catch { }
            }
          }
          if ($nome -notmatch 'Mestre do PC') { continue }
          if (Test-Path $v.path) { $achados += [pscustomobject]@{ Id = $prop.Name; Path = $v.path; Versao = $versao } }
        }
      }
    }
  }
  return $achados | Sort-Object Path -Unique
}

if (-not $Destino) {
  $alvos = Find-RegisteredPaths
  if (-not $alvos) {
    Write-Host "Nenhuma copia unpacked do Mestre do PC registrada no Chrome/Edge." -ForegroundColor Yellow
    Write-Host "Carregue a pasta $fonte em chrome://extensions (Modo do desenvolvedor)." -ForegroundColor Cyan
    exit 1
  }
  Write-Host "Copias registradas no navegador:" -ForegroundColor Cyan
  $i = 1
  foreach ($a in $alvos) { Write-Host ("  [{0}] v{1}  {2}  ({3})" -f $i, $a.Versao, $a.Path, $a.Id); $i++ }
  $Destino = $alvos[0].Path
  Write-Host "Sincronizando com: $Destino" -ForegroundColor Cyan
}

if (-not (Test-Path $Destino)) { throw "Destino inexistente: $Destino" }
if ((Resolve-Path $Destino).Path -eq (Resolve-Path $fonte).Path) {
  Write-Host "Destino e a propria fonte — nada a sincronizar." -ForegroundColor Green
  exit 0
}

# Arquivos de producao: derivados da lista filesToInclude do build.js (fonte unica,
# evita o desalinhamento que deixava activity.js fora da copia carregada).
$buildjs = Get-Content (Join-Path $fonte 'build.js') -Raw
$corpo = [regex]::Match($buildjs, 'const filesToInclude\s*=\s*\[([\s\S]*?)\];').Groups[1].Value
$arquivos = [regex]::Matches($corpo, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique
if (-not $arquivos) { throw "filesToInclude nao encontrado em build.js" }
$pastas = $arquivos | Split-Path -Parent | Where-Object { $_ -and $_ -ne '.' } | Select-Object -Unique

$copiados = 0
foreach ($rel in $arquivos) {
  $origem = Join-Path $fonte $rel
  if (-not (Test-Path $origem)) { continue }
  Copy-Item $origem (Join-Path $Destino $rel) -Force
  $copiados++
}
foreach ($pasta in $pastas) {
  $origem = Join-Path $fonte $pasta
  if (Test-Path $origem) {
    Copy-Item $origem (Join-Path $Destino $pasta) -Recurse -Force
    $copiados++
  }
}

# Preserva o ID ja registrado: sem "key", o ID volta a ser derivado do caminho.
$manifestDestino = Join-Path $Destino 'manifest.json'
$manifest = Get-Content $manifestDestino -Raw | ConvertFrom-Json
$manifest.PSObject.Properties.Remove('key')
($manifest | ConvertTo-Json -Depth 12) | Set-Content $manifestDestino -Encoding UTF8

Write-Host ""
Write-Host "OK: $copiados item(ns) copiado(s) para $Destino" -ForegroundColor Green
Write-Host "Versao sincronizada: $($manifest.version) (sem 'key' para manter o ID registrado)" -ForegroundColor Green
Write-Host ""
Write-Host "Agora abra chrome://extensions (ou edge://extensions) e clique em 'Recarregar'" -ForegroundColor Cyan
Write-Host "na extensao 'Mestre do PC - Integracao'. O chat aparece no popup como 'Chat com IA'." -ForegroundColor Cyan

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUbNVDQGAXiemhhIl+b0fxVEOj
# mRWgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUyytQMWdvQ9G3WJu5Ux5+KHNSAJYwDQYJKoZI
# hvcNAQEBBQAEggEAW+5gxJ4lg/n1GBeOQnkjbGQKC5mqOOMAvgiYPP2pz7IsHkoI
# PUhuPsAiUgDCU0A6ftYL/Z9LRwRk9dviLaj/m5XGRvCWxMjHIt8Ax2k73AF5MXp8
# BghQ3BnvQ2/ScT98NWskkuDg3hGFZXP2Loua9FYWFGa5KiAO6BjRNPV4uwPdmZDA
# VhI1BWHPjYpVzJC+cnhWWa6NaZEVLivJlgZ41Mm2APqHR4rM6aFCIqg31ZTnh0dq
# ecxFnS49+jnd/BwXssjE0DmkbE3miCENJOZFDdEVg1GpyqfPS8sORJCwF/uv35hx
# wihb3iqhFXrb5r3p3oTz5rZccpWO4bklPMn1Lg==
# SIG # End signature block
