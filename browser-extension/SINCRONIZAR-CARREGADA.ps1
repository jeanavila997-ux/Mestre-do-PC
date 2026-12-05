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

# Arquivos de producao (mesma lista do build.js, sem testes/build).
$arquivos = @(
  'manifest.json', 'popup.html', 'popup.js', 'background.js', 'tab-actions.js',
  'settings.js', 'tools.html', 'tools.js', 'tools-core.js', 'tools-actions.js',
  'page-scripts.js', 'mestre-api.js', 'llm-providers.js', 'options.html', 'options.js',
  'chat.html', 'chat.js', 'chat-core.js'
)
$pastas = @('icons')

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
