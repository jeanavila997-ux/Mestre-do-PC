#Requires -Version 7
<#
.SYNOPSIS
  Instala/atualiza pré-requisitos do Mestre do PC via winget, com versão pinada.

.DESCRIPTION
  Versão pinada e SHA256 registrado no catálogo: o manifesto winget do vt-cli
  NÃO é mantido pela VirusTotal (aviso do README oficial). O binário é oficial,
  o manifesto é da comunidade. Por isso:
    1. Sempre instala com --version exata (nunca "latest");
    2. Registra o SHA256 esperado do ZIP oficial no comentário abaixo;
    3. Verifica o binário instalado quando possível (winget hash mismatch = aborta);
    4. Exibe o estado da credencial VTCLI_APIKEY sem revelar o valor.

.EXAMPLE
  pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli
  pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -Sha256Confirmado $true
#>
param(
  [Parameter(Mandatory)]
  [ValidateSet('vt-cli')]
  [string] $Pacote,

  # Só instala se o operador confirmar que o SHA256 corresponde ao publicado
  # (docs/VT-CLI.md). Sem isso, o script explica e sai.
  [switch] $Sha256Confirmado
)

$ErrorActionPreference = 'Stop'

# Catálogo de pacotes pinados do Mestre do PC.
# Atualizar aqui + docs/VT-CLI.md sempre que houver nova versão.
$catalogo = @{
  'vt-cli' = @{
    Id          = 'VirusTotal.vt-cli'
    Versao      = '1.3.1'
    # SHA256 do ZIP oficial vt-cli v1.3.1 (Windows x64) — README oficial.
    Sha256      = '0B355668ACBD181B2B8D9A04BCF70853616FB7A96F41491243B8DAAA077DA947'
    Moniker     = 'vt'
    Aviso       = 'O manifesto winget NÃO é mantido pela VirusTotal; o binário é oficial. SHA256 pinado.'
  }
}

$pkg = $catalogo[$Pacote]
Write-Host "===== Pré-requisito: $Pacote =====" -ForegroundColor Cyan
Write-Host "  winget id : $($pkg.Id)"
Write-Host "  versão    : $($pkg.Versao)"
Write-Host "  SHA256    : $($pkg.Sha256)"
Write-Host "  aviso     : $($pkg.Aviso)" -ForegroundColor Yellow

if (-not $Sha256Confirmado) {
  Write-Host ""
  Write-Host "Para instalar, confirme que o SHA256 acima bate com o oficial e repita com -Sha256Confirmado." -ForegroundColor Yellow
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
} else {
  Write-Host "  $($pkg.Moniker) ainda não está no PATH desta sessão (normal após instalar). Abra um terminal novo." -ForegroundColor Yellow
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
