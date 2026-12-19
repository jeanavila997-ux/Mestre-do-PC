#Requires -Version 7
<#
.SYNOPSIS
  Instala/verifica pré-requisitos do Mestre do PC via winget, com versão pinada.

.DESCRIPTION
  O manifesto winget do vt-cli NÃO é mantido pela VirusTotal (aviso do README
  oficial); o binário é oficial. Por isso o controle é feito em duas camadas:

    1. ARTEFATO  — `-VerificarArtefato` baixa o pacote com `winget download`
                   (sem instalar) e compara o SHA256 do arquivo baixado com o
                   SHA256 pinado. É a prova real de que o download é o esperado.
    2. BINÁRIO   — após instalar, calcula o SHA256 do executável em disco e
                   compara com `Sha256Binario` do catálogo. Se o catálogo ainda
                   não tem o valor, exibe o hash calculado (TOFU: o operador
                   confere uma vez e fixa em docs/VT-CLI.md + no catálogo).

  Nunca imprime segredos. Nenhuma instalação ocorre sem -Sha256Confirmado.

.EXAMPLE
  # 1) baixar e conferir o artefato (não instala nada)
  pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -VerificarArtefato

  # 2) instalar com a versão pinada
  pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -Sha256Confirmado

  # 3) conferir o binário já instalado
  pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -VerificarBinario
#>
param(
  [Parameter(Mandatory)]
  [ValidateSet('vt-cli')]
  [string] $Pacote,

  # Só instala se o operador confirmar que o SHA256 corresponde ao publicado
  # (docs/VT-CLI.md). Sem isso, o script explica e sai.
  [switch] $Sha256Confirmado,

  # Baixa o artefato com winget download e confere o SHA256 (não instala).
  [switch] $VerificarArtefato,

  # Calcula e confere o SHA256 do executável já instalado (não instala).
  [switch] $VerificarBinario
)

$ErrorActionPreference = 'Stop'

# Catálogo de pacotes pinados do Mestre do PC.
# Atualizar aqui + docs/VT-CLI.md sempre que houver nova versão.
$catalogo = @{
  'vt-cli' = @{
    Id            = 'VirusTotal.vt-cli'
    Versao        = '1.3.1'
    Moniker       = 'vt'
    # SHA256 do ZIP oficial vt-cli v1.3.1 (Windows x64) — README oficial.
    Sha256        = '0B355668ACBD181B2B8D9A04BCF70853616FB7A96F41491243B8DAAA077DA947'
    # SHA256 do executável vt.exe extraído do ZIP acima (v1.3.1, 16.380.928 bytes).
    # Proveniência: ZIP baixado do release oficial conferiu com Sha256; extraído
    # e hasheado. Vazio = TOFU (o script exibe o hash para o operador fixar).
    Sha256Binario = '1F46C735B74A0A094B10FAA3C58FEE84577E767E2C7DF3C2B0799EC8FF85C404'
    Aviso         = 'O manifesto winget NÃO é mantido pela VirusTotal; o binário é oficial. SHA256 pinado.'
  }
}

$pkg = $catalogo[$Pacote]

function Write-Cabecalho {
  Write-Host "===== Pré-requisito: $Pacote =====" -ForegroundColor Cyan
  Write-Host "  winget id : $($pkg.Id)"
  Write-Host "  versão    : $($pkg.Versao)"
  Write-Host "  SHA256 zip: $($pkg.Sha256)"
  Write-Host "  aviso     : $($pkg.Aviso)" -ForegroundColor Yellow
}

function Get-Sha256([string] $Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

function Test-Artefato {
  Write-Host ""
  Write-Host "Baixando o artefato com 'winget download' (nada é instalado)..." -ForegroundColor Cyan
  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("mestre-prereq-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Path $tmp -Force | Out-Null
  try {
    winget download --id $pkg.Id -e --version $pkg.Versao --download-directory $tmp --accept-package-agreements --accept-source-agreements | Out-Host
    if ($LASTEXITCODE -ne 0) {
      Write-Host "  winget download falhou (exit $LASTEXITCODE)." -ForegroundColor Red
      return 2
    }

    $arquivos = @(Get-ChildItem -LiteralPath $tmp -File -Recurse |
      Where-Object { $_.Extension -in '.zip', '.msi', '.exe', '.msix', '.appx', '.appxbundle' })
    if ($arquivos.Count -eq 0) {
      Write-Host "  nenhum artefato encontrado em $tmp." -ForegroundColor Red
      return 2
    }

    $falhou = $false
    foreach ($f in $arquivos) {
      $hash = Get-Sha256 $f.FullName
      $bate = ($hash -eq $pkg.Sha256.ToUpperInvariant())
      $cor = if ($bate) { 'Green' } else { 'Yellow' }
      Write-Host ("  {0} ({1:N0} bytes)" -f $f.Name, $f.Length)
      Write-Host ("    SHA256 calculado : {0}" -f $hash) -ForegroundColor $cor
      if ($bate) {
        Write-Host "    ✔ CONFERE com o SHA256 pinado." -ForegroundColor Green
      } else {
        Write-Host "    ⚠ NÃO confere com o pin (o pin pode ser de outro arquivo do pacote)." -ForegroundColor Yellow
        $falhou = $true
      }
    }
    return $(if ($falhou) { 1 } else { 0 })
  }
  finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Test-Binario {
  Write-Host ""
  Write-Host "Verificando o binário instalado..." -ForegroundColor Cyan
  $cmd = Get-Command $pkg.Moniker -ErrorAction SilentlyContinue
  if (-not $cmd) {
    Write-Host "  $($pkg.Moniker) não está no PATH desta sessão. Abra um terminal novo e repita." -ForegroundColor Yellow
    return 2
  }
  $hash = Get-Sha256 $cmd.Source
  Write-Host "  caminho  : $($cmd.Source)"
  Write-Host "  SHA256   : $hash"

  if (-not $pkg.Sha256Binario) {
    Write-Host "  ℹ Sem pin do binário no catálogo (TOFU)." -ForegroundColor Yellow
    Write-Host "    Confira este hash com a fonte oficial e fixe em:" -ForegroundColor DarkGray
    Write-Host "      scripts/install-prereqs.ps1  -> Sha256Binario" -ForegroundColor DarkGray
    Write-Host "      docs/VT-CLI.md               -> tabela de verificação" -ForegroundColor DarkGray
    return 0
  }
  $bate = ($hash -eq $pkg.Sha256Binario.ToUpperInvariant())
  if ($bate) {
    Write-Host "  ✔ CONFERE com o pin do binário." -ForegroundColor Green
    return 0
  }
  Write-Host "  ✖ DIVERGE do pin do binário ($($pkg.Sha256Binario))." -ForegroundColor Red
  Write-Host "    Não use este binário até investigar." -ForegroundColor Red
  return 1
}

Write-Cabecalho

# Modos de verificação: não instalam nada e saem com código próprio.
if ($VerificarArtefato) {
  exit (Test-Artefato)
}
if ($VerificarBinario) {
  exit (Test-Binario)
}

if (-not $Sha256Confirmado) {
  Write-Host ""
  Write-Host "Nada foi instalado. Opções:" -ForegroundColor Yellow
  Write-Host "  -VerificarArtefato   baixa e confere o SHA256 do pacote (recomendado antes de instalar)"
  Write-Host "  -Sha256Confirmado    instala a versão pinada $($pkg.Versao)"
  Write-Host "  -VerificarBinario    confere o SHA256 do executável já instalado"
  Write-Host "Documentação: docs/VT-CLI.md" -ForegroundColor DarkGray
  exit 0
}

Write-Host ""
Write-Host "Instalando $($pkg.Id) v$($pkg.Versao) (pinado, --silent)..." -ForegroundColor Cyan
winget install --id $pkg.Id -e --version $pkg.Versao --silent --accept-package-agreements --accept-source-agreements
$exit = $LASTEXITCODE

if ($exit -ne 0) {
  Write-Host ""
  Write-Host "winget falhou (exit $exit). Nada foi alterado." -ForegroundColor Red
  exit $exit
}

Write-Host ""
Write-Host "Verificando binário no PATH..." -ForegroundColor Cyan
$bin = Get-Command $pkg.Moniker -ErrorAction SilentlyContinue
if ($bin) {
  Write-Host "  OK: $($bin.Source)" -ForegroundColor Green
  & $pkg.Moniker version
  $codigoBin = Test-Binario
  if ($codigoBin -eq 1) {
    Write-Host ""
    Write-Host "Binário instalado divergiu do pin. Instalação concluída, mas NÃO use até investigar." -ForegroundColor Red
    exit 1
  }
} else {
  Write-Host "  $($pkg.Moniker) ainda não está no PATH desta sessão (normal após instalar). Abra um terminal novo e rode com -VerificarBinario." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "===== Credencial VTCLI_APIKEY =====" -ForegroundColor Cyan
if ($env:VTCLI_APIKEY) {
  Write-Host "  VTCLI_APIKEY presente no ambiente." -ForegroundColor Green
} else {
  Write-Host "  VTCLI_APIKEY ausente. Adicione em .env.local (não no .env.example):" -ForegroundColor Yellow
  Write-Host "    VTCLI_APIKEY=<sua-chave>" -ForegroundColor DarkGray
  Write-Host "  Alternativa: rode 'vt init' (grava no seu home, não no projeto)."
}
Write-Host ""
Write-Host "Concluído. Nenhuma senha/token foi exibida." -ForegroundColor Green

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUz9ca+rucOL10Atvs07SHPMRR
# /cqgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUDw67DZpVR92TNHbRwGuPLxt1fKAwDQYJKoZI
# hvcNAQEBBQAEggEArZ4UMj7R05vg1A8samrSLU2faj7obcV1Z5G/NEvL0OJaDIcu
# i9puLgcM7/SUaO8+Xyi86xQD2YO6BMbys7ZX4712wzI2sf7qW/2tM8dAJyGnH/Kk
# S5XjBFCFxVPMxSYCq7AdH2i1a9lyAs2V6xAfUGIgBGzcAqGN1Ax7SWMrWCVw7/T7
# CuWmrvF0zwfF6Op32W2IVV5hOCku/mfz99L1k8yPbazGx38QoT0yrPRxXJ3ccm1p
# CWl/RsWKuNRvfdEvubbgZE0ZLi4g6txj04vo+RIE2pWUbzwxt1YOBmABDGdqn2sg
# /lwReCjm0McfLD8vv56tyIeO5Oh1WZSQa9TNhw==
# SIG # End signature block
