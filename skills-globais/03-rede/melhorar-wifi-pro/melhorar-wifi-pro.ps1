<#
 .SYNOPSIS
   Melhoria Wi-Fi PRO — diagnostico e recomendacoes (somente leitura).
 .DESCRIPTION
   v2.0.0 — reescrita da skill melhorar-wifi-local.
   Coleta interface Wi-Fi, driver, ocupacao de canais, latencia ao gateway
   e postura de seguranca; gera JSON + dashboard HTML + relatorio MD.
   NAO altera nenhuma configuracao do sistema ou do roteador.
   NAO le senhas de perfis Wi-Fi (nunca usa netsh ... key=clear).
 .NOTES
   Recomendado: PowerShell 7+ (pwsh). Compativel com 5.1 (HTML sai com BOM).
   Todas as saidas ficam na pasta da skill.
#>
[CmdletBinding()]
param(
  [string]$Interface = 'Wi-Fi',
  [string]$OutJson = '',
  [switch]$GenerateDashboard,
  [switch]$SkipDriverCheck,
  [switch]$SkipPing
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
if (-not $OutJson) { $OutJson = Join-Path $Root 'dados-wifi-pro.json' }
$ScriptVersion = '2.0.0'

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
function Get-MapVal {
  # Busca valor no mapa netsh por um ou mais rotulos (pt-BR e en-US).
  # 1a passada: chave EXATA (evita 'SSID' casar com 'BSSID').
  # 2a passada: substring (para rotulos parciais como 'Autentica').
  param([hashtable]$Map, [string[]]$Needles)
  foreach ($needle in $Needles) {
    foreach ($k in $Map.Keys) {
      if ($k -eq $needle) { return $Map[$k] }
    }
  }
  foreach ($needle in $Needles) {
    foreach ($k in $Map.Keys) {
      if ($k -match [regex]::Escape($needle)) { return $Map[$k] }
    }
  }
  return $null
}

function Protect-Html {
  # Escape obrigatorio: SSID/BSSID vem de terceiros e poderia conter markup.
  param([AllowNull()][string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return '' }
  return $Text.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;').Replace("'", '&#39;')
}

function Write-Utf8File {
  param([string]$Path, [string]$Content)
  if ($PSVersionTable.PSVersion.Major -ge 6) {
    Set-Content -Path $Path -Value $Content -Encoding utf8NoBOM -Force
  } else {
    Set-Content -Path $Path -Value $Content -Encoding UTF8 -Force
  }
}

function ConvertTo-ChannelMap {
  # netsh wlan show interfaces -> hashtable rotulo:valor (bilíngue)
  param([string]$Raw)
  $map = @{}
  foreach ($line in ($Raw -split "`r?`n")) {
    if ($line -match '^\s*([^:]+?)\s*:\s*(.+?)\s*$') {
      $map[$matches[1].Trim()] = $matches[2].Trim()
    }
  }
  return $map
}

# ---------------------------------------------------------------------------
# 1) Interface atual
# ---------------------------------------------------------------------------
Write-Host "=== Melhoria Wi-Fi PRO v$ScriptVersion ===" -ForegroundColor Cyan
$raw = netsh wlan show interfaces 2>$null | Out-String
if (-not $raw -or $raw -notmatch 'SSID') {
  Write-Error "Nenhuma interface Wi-Fi conectada encontrada (netsh wlan show interfaces)."
  exit 1
}
# Se houver mais de uma interface, prioriza o bloco da interface pedida.
$blocks = $raw -split "(`r?`n){2,}"
$block = $blocks | Where-Object { $_ -match [regex]::Escape($Interface) -and $_ -match 'SSID' } | Select-Object -First 1
if (-not $block) { $block = $blocks | Where-Object { $_ -match 'SSID' } | Select-Object -First 1 }
$map = ConvertTo-ChannelMap -Raw $block

$ssid = Get-MapVal $map @('SSID')
$channel = 0
$chanRaw = Get-MapVal $map @('Canal', 'Channel')
if ($chanRaw -match '(\d+)') { $channel = [int]$matches[1] }
$signalPct = 0
$sigRaw = Get-MapVal $map @('Sinal', 'Signal')
if ($sigRaw -match '(\d+)') { $signalPct = [int]$matches[1] }
$rxMbps = 0; $txMbps = 0
$rxRaw = Get-MapVal $map @('Taxa de recep', 'Receive rate')
$txRaw = Get-MapVal $map @('Taxa de transmiss', 'Transmit rate')
if ($rxRaw -match '([\d.,]+)') { $rxMbps = [int][double]($matches[1] -replace ',', '.') }
if ($txRaw -match '([\d.,]+)') { $txMbps = [int][double]($matches[1] -replace ',', '.') }

$current = [pscustomobject]@{
  ssid            = $ssid
  bssid           = (Get-MapVal $map @('BSSID'))
  band            = (Get-MapVal $map @('Banda', 'Band'))
  channel         = $channel
  signal_percent  = $signalPct
  rx_mbps         = $rxMbps
  tx_mbps         = $txMbps
  radio           = (Get-MapVal $map @('Tipo de r', 'Radio type'))
  auth_mode       = (Get-MapVal $map @('Autentica', 'Authentication'))
  cipher          = (Get-MapVal $map @('Cifra', 'Cipher'))
  connection_mode = (Get-MapVal $map @('Modo de conex', 'Connection mode'))
}
# RSSI estimado a partir do sinal % (netsh nao expoe RSSI real na maioria das builds).
# Aproximacao usual: RSSI ~ (sinal% / 2) - 100 dBm. Marcar como estimativa.
$current | Add-Member -NotePropertyName rssi_estimado_dbm -NotePropertyValue ([math]::Round($signalPct / 2 - 100, 0))

Write-Host ("SSID {0} | Banda {1} | Canal {2} | Sinal {3}% | Rx {4} / Tx {5} Mbps" -f $current.ssid, $current.band, $channel, $signalPct, $rxMbps, $txMbps)

# ---------------------------------------------------------------------------
# 2) Redes vizinhas — apenas contagem por canal (privacidade: sem SSID alheio)
# ---------------------------------------------------------------------------
$rawN = netsh wlan show networks mode=bssid 2>$null | Out-String
$channelCount = @{}
$totalBssids = 0
foreach ($line in ($rawN -split "`r?`n")) {
  if ($line -match '^\s*BSSID\s+\d+\s*:') { $totalBssids++ }
  if ($line -match '^\s*(Canal|Channel)\s*:\s*(\d+)\s*$') {
    $c = [int]$matches[2]
    if (-not $channelCount.ContainsKey($c)) { $channelCount[$c] = 0 }
    $channelCount[$c]++
  }
}
$porCanal = @($channelCount.GetEnumerator() | Sort-Object { [int]$_.Key } | ForEach-Object {
  [pscustomobject]@{ canal = [int]$_.Key; bssids = $_.Value }
})
Write-Host ("Vizinhanca: {0} BSSIDs em {1} canais" -f $totalBssids, $porCanal.Count)

# ---------------------------------------------------------------------------
# 3) Recomendacao de canal — 5 GHz, sem DFS, ocupacao real
# ---------------------------------------------------------------------------
$nonDfsLow  = @(36, 40, 44, 48)
$nonDfsHigh = @(149, 153, 157, 161, 165)
$recChannel = $channel
$recMotivo  = 'Canal atual adequado.'
if ($current.band -match '5') {
  $pool = if ($nonDfsHigh -contains $channel) { $nonDfsHigh } else { $nonDfsLow }
  $best = $null
  foreach ($c in $pool) {
    $occ = 0
    if ($channelCount.ContainsKey($c)) { $occ = $channelCount[$c] }
    # Penaliza o canal atual em 0 (empate favorece ficar); vizinho no mesmo canal conta.
    if ($null -eq $best -or $occ -lt $best.Occ) { $best = [pscustomobject]@{ Channel = $c; Occ = $occ } }
  }
  if ($best -and $best.Channel -ne $channel) {
    $curOcc = 0
    if ($channelCount.ContainsKey($channel)) { $curOcc = $channelCount[$channel] }
    if ($best.Occ -lt $curOcc) {
      $recChannel = $best.Channel
      $recMotivo  = "Canal $channel tem $curOcc BSSID(s); canal $($best.Channel) tem $($best.Occ)."
    }
  }
}

# ---------------------------------------------------------------------------
# 4) Largura de canal — fisica correta (160 MHz so nos centros 50 e 114)
# ---------------------------------------------------------------------------
$widthRec = '80 MHz'
$widthNote = 'Canal 149-165 comporta no maximo 80 MHz (a faixa so tem 100 MHz uteis).'
if ($nonDfsLow -contains $channel) {
  $widthRec = '160 MHz possivel (centro 50, canais 36-64) — exige roteador compativel'
  $widthNote = '160 MHz no bloco 36-64 nao usa DFS; no bloco 100-128 (centro 114) usa DFS.'
}
$estimatedWidth = 'desconhecida'
if ($current.radio -match 'ax|ac') {
  if ($rxMbps -gt 0 -and $rxMbps -le 650) { $estimatedWidth = 'provavel 80 MHz (2 streams, estimativa pela taxa)' }
  elseif ($rxMbps -gt 650 -and $rxMbps -le 1300) { $estimatedWidth = 'provavel 160 MHz ou 80 MHz com MCS alto (estimativa)' }
}

# ---------------------------------------------------------------------------
# 5) Driver — Get-NetAdapter (fonte primaria) + netsh (fallback bilingue)
# ---------------------------------------------------------------------------
$driver = [pscustomobject]@{ nome = $null; versao = $null; data = $null; fonte = $null }
if (-not $SkipDriverCheck) {
  try {
    $adapter = Get-NetAdapter -Name $Interface -ErrorAction SilentlyContinue
    if (-not $adapter) {
      $adapter = Get-NetAdapter -Physical -ErrorAction SilentlyContinue |
        Where-Object { $_.PhysicalMediaType -match '802.11' } | Select-Object -First 1
    }
    if ($adapter) {
      $driver.nome = $adapter.InterfaceDescription
      $driver.versao = $adapter.DriverVersion
      $driver.data = [string]$adapter.DriverDate
      $driver.fonte = 'Get-NetAdapter'
    }
  } catch { $driver.fonte = 'Get-NetAdapter falhou' }
  if (-not $driver.versao) {
    $drRaw = netsh wlan show drivers 2>$null | Out-String
    if ($drRaw -match '(Vers[aã]o|Version)\s*:\s*([\d.]+)') {
      $driver.versao = $matches[2]
      $driver.fonte = 'netsh wlan show drivers'
    }
  }
  Write-Host ("Driver: {0} | {1} | {2}" -f $driver.nome, $driver.versao, $driver.data)
}

# ---------------------------------------------------------------------------
# 6) Seguranca — autenticacao, cifra, PMF (802.11w). Nunca le senhas.
# ---------------------------------------------------------------------------
$secAlerts = @()
$secLevel = 'ok'
$auth = [string]$current.auth_mode
$cipher = [string]$current.cipher
if ($auth -match 'Aberta|Open|WEP') {
  $secLevel = 'critico'
  $secAlerts += 'Rede aberta ou WEP: trafego legivel por terceiros. Migre para WPA2-AES ou WPA3 imediatamente.'
} elseif ($auth -match '^WPA-Personal|WPA\s' -and $auth -notmatch 'WPA2|WPA3') {
  $secLevel = 'alto'
  $secAlerts += 'WPA (v1) legado: vulneravel. Migre para WPA2-AES/CCMP ou WPA3.'
}
if ($cipher -match 'TKIP') {
  if ($secLevel -eq 'ok') { $secLevel = 'alto' }
  $secAlerts += 'Cifra TKIP: quebravel e limita taxas a 54 Mbps. Use AES/CCMP.'
}
if ($auth -match 'WPA2-Personal' -and $secLevel -eq 'ok') {
  $secAlerts += 'WPA2-Personal adequado; se roteador e clientes suportarem, considere WPA2/WPA3 transicional ou WPA3 (protege contra offline dictionary attack).'
}
$pmf = 'desconhecido'
$drRaw2 = netsh wlan show drivers 2>$null | Out-String
if ($drRaw2 -match '802\.11w\s*:\s*(\S+)') { $pmf = $matches[1] }
if ($pmf -match 'Sim|Yes') {
  $secAlerts += 'Adaptador suporta PMF (802.11w): ative "Protected Management Frames" no roteador para mitigar deauth attacks.'
}
$secAlerts += 'Desative WPS no roteador (PIN brute-force). Nenhuma senha foi lida ou gravada por este script.'
$security = [pscustomobject]@{
  autenticacao = $current.auth_mode
  cifra        = $current.cipher
  pmf_suporte  = $pmf
  nivel        = $secLevel
  alertas      = $secAlerts
}

# ---------------------------------------------------------------------------
# 7) Latencia ao gateway (ICMP local, somente leitura)
# ---------------------------------------------------------------------------
$latency = $null
if (-not $SkipPing) {
  try {
    $gw = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
      Sort-Object RouteMetric | Select-Object -First 1).NextHop
    $ip = $null
    if ($gw -and [System.Net.IPAddress]::TryParse($gw, [ref]$ip)) {
      $ping = New-Object System.Net.NetworkInformation.Ping
      $rtts = @()
      $lost = 0
      for ($i = 0; $i -lt 4; $i++) {
        $reply = $ping.Send($gw, 1000)
        if ($reply.Status -eq 'Success') { $rtts += [double]$reply.RoundtripTime } else { $lost++ }
      }
      $ping.Dispose()
      $media = $null; $max = $null
      if ($rtts.Count -gt 0) {
        $media = [math]::Round(($rtts | Measure-Object -Average).Average, 1)
        $max = ($rtts | Measure-Object -Maximum).Maximum
      }
      $latency = [pscustomobject]@{
        gateway = $gw; amostras = 4; respostas = $rtts.Count
        media_ms = $media; max_ms = $max; perda_pct = [math]::Round($lost / 4 * 100, 0)
      }
      Write-Host ("Gateway {0}: media {1} ms | max {2} ms | perda {3}%" -f $gw, $media, $max, $latency.perda_pct)
    }
  } catch { Write-Warning "Ping ao gateway falhou: $($_.Exception.Message)" }
}

# ---------------------------------------------------------------------------
# 8) Recomendacoes consolidadas
# ---------------------------------------------------------------------------
$recs = @()
$recs += [pscustomobject]@{ id = 'canal'; prioridade = $(if ($recChannel -ne $channel) { 'media' } else { 'info' }); titulo = "Canal: manter $channel"; detalhe = $(if ($recChannel -ne $channel) { "Sugerido $recChannel. $recMotivo Aplique no roteador." } else { $recMotivo }) }
if ($recChannel -ne $channel) { $recs[0].titulo = "Canal: $channel -> $recChannel" }
$recs += [pscustomobject]@{ id = 'largura'; prioridade = 'info'; titulo = "Largura: $widthRec"; detalhe = "$widthNote Largura atual estimada: $estimatedWidth." }
if ($signalPct -lt 70) {
  $recs += [pscustomobject]@{ id = 'sinal'; prioridade = 'alta'; titulo = "Sinal fraco ($signalPct%)"; detalhe = 'Aproxime o PC do roteador, remova obstaculos ou reposicione antenas; sinal baixo derruba MCS e throughput.' }
}
if ($latency -and $latency.media_ms -ne $null -and $latency.media_ms -gt 20) {
  $recs += [pscustomobject]@{ id = 'latencia'; prioridade = 'alta'; titulo = "Latencia local alta ($($latency.media_ms) ms ao gateway)"; detalhe = 'Latencia ao proprio roteador deveria ficar < 10 ms; investigue interferencia, carga do roteador ou canal congestionado.' }
}
if ($secLevel -ne 'ok') {
  $recs += [pscustomobject]@{ id = 'seguranca'; prioridade = 'critica'; titulo = "Seguranca: $secLevel"; detalhe = ($secAlerts -join ' ') }
} else {
  $recs += [pscustomobject]@{ id = 'seguranca'; prioridade = 'info'; titulo = 'Seguranca: sem risco critico'; detalhe = ($secAlerts -join ' ') }
}
$driverStatus = 'verificar'
if ($driver.versao -and $driver.versao -like '24*') { $driverStatus = 'serie 24.x (heuristica: recente)' }
$recs += [pscustomobject]@{ id = 'driver'; prioridade = 'info'; titulo = "Driver $($driver.versao)"; detalhe = "Fonte: $($driver.fonte). Status: $driverStatus. Em caso de instabilidade, baixe o driver mais recente do fabricante (Intel/Killer)." }

# ---------------------------------------------------------------------------
# 9) Saidas — JSON, HTML (com escape), MD
# ---------------------------------------------------------------------------
$result = [pscustomobject]@{
  meta = [pscustomobject]@{
    geradoEm  = (Get-Date).ToString('s')
    host      = $env:COMPUTERNAME
    script    = $PSCommandPath
    versao    = $ScriptVersion
    interface = $Interface
    somenteLeitura = $true
  }
  current        = $current
  driver         = $driver
  neighbors      = [pscustomobject]@{ totalBssids = $totalBssids; porCanal = $porCanal }
  latency        = $latency
  security       = $security
  recommendations = $recs
}
$result | ConvertTo-Json -Depth 8 | Set-Content -Path $OutJson -Encoding UTF8 -Force
Write-Host "JSON: $OutJson" -ForegroundColor Green

$mdLines = @()
$mdLines += "# Relatorio Wi-Fi PRO — $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
$mdLines += ""
$mdLines += "- Host: $env:COMPUTERNAME | Interface: $Interface | Script v$ScriptVersion (somente leitura)"
$mdLines += "- SSID: $($current.ssid) | Banda: $($current.band) | Canal: $channel | Sinal: $signalPct% (~$($current.rssi_estimado_dbm) dBm est.)"
$mdLines += "- Taxas: Rx $rxMbps / Tx $txMbps Mbps | Radio: $($current.radio) | Driver: $($driver.versao)"
if ($latency) { $mdLines += "- Gateway $($latency.gateway): media $($latency.media_ms) ms, perda $($latency.perda_pct)%" }
$mdLines += "- Seguranca: $($current.auth_mode) / $($current.cipher) — nivel $secLevel"
$mdLines += ""
$mdLines += "## Recomendacoes"
foreach ($r in $recs) { $mdLines += "- **[$($r.prioridade)] $($r.titulo)** — $($r.detalhe)" }
$mdLines += ""
$mdLines += "## Privacidade"
$mdLines += "Este relatorio contem SSID/BSSID, que podem revelar sua localizacao em bases publicas (ex.: Wigle). Nao publique sem anonizar."
Write-Utf8File -Path (Join-Path $Root 'relatorio-wifi-pro.md') -Content ($mdLines -join "`r`n")
Write-Host "MD: $(Join-Path $Root 'relatorio-wifi-pro.md')" -ForegroundColor Green

if ($GenerateDashboard) {
  $kpiRows = ''
  foreach ($r in $recs) {
    $kpiRows += "<div class='rec'><strong>$(Protect-Html $r.titulo)</strong> <span class='tag'>$(Protect-Html $r.prioridade)</span><p>$(Protect-Html $r.detalhe)</p></div>`r`n"
  }
  $latText = 'nao coletada'
  if ($latency) { $latText = "$($latency.media_ms) ms (perda $($latency.perda_pct)%)" }
  $template = @'
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Wi-Fi PRO — Mestre do PC</title>
<style>
:root { --bg:#050b12; --panel:#0b1520; --line:#1c3347; --text:#e8f1f8; --muted:#8aa0b5; --cyan:#00d4ff; --radius:14px; }
* { box-sizing:border-box; } body { margin:0; font-family:system-ui, sans-serif; background:var(--bg); color:var(--text); }
.wrap { max-width:1100px; margin:0 auto; padding:2rem; }
.kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:.85rem; margin:1rem 0; }
.kpi { background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); padding:1rem; }
.kpi strong { color:var(--cyan); display:block; font-size:.85rem; margin-bottom:.4rem; }
.kpi .value { font-family:ui-monospace,monospace; font-size:1.6rem; }
.rec { background:var(--panel); border-left:4px solid var(--cyan); padding:.8rem; margin:.5rem 0; border-radius:0 var(--radius) var(--radius) 0; }
.tag { color:var(--muted); font-size:.75rem; margin-left:.5rem; text-transform:uppercase; }
footer { margin-top:2rem; color:var(--muted); font-size:.85rem; border-top:1px solid var(--line); padding-top:1rem; }
</style>
</head>
<body>
<div class="wrap">
<h1>Wi-Fi PRO — diagnostico local</h1>
<div class="kpis">
<div class="kpi"><strong>Sinal</strong><div class="value">{{SINAL}}%</div></div>
<div class="kpi"><strong>Taxa Rx</strong><div class="value">{{RX}} Mbps</div></div>
<div class="kpi"><strong>Taxa Tx</strong><div class="value">{{TX}} Mbps</div></div>
<div class="kpi"><strong>Canal</strong><div class="value">{{CANAL}}</div></div>
<div class="kpi"><strong>Latencia gateway</strong><div class="value">{{LAT}}</div></div>
</div>
<p><strong>SSID:</strong> {{SSID}} · <strong>Banda:</strong> {{BANDA}} · <strong>Radio:</strong> {{RADIO}}</p>
<p><strong>Seguranca:</strong> {{AUTH}} / {{CIPHER}} — nivel {{SECLEVEL}} · <strong>Driver:</strong> {{DRIVER}}</p>
<h2>Recomendacoes</h2>
{{RECS}}
<footer>Gerado em {{DATA}} · Host {{HOST}} · Script v{{VER}} (somente leitura). SSID/BSSID podem revelar localizacao; anonize antes de compartilhar.</footer>
</div>
</body>
</html>
'@
  $html = $template.
    Replace('{{SINAL}}', [string]$signalPct).
    Replace('{{RX}}', [string]$rxMbps).
    Replace('{{TX}}', [string]$txMbps).
    Replace('{{CANAL}}', [string]$channel).
    Replace('{{LAT}}', (Protect-Html $latText)).
    Replace('{{SSID}}', (Protect-Html $current.ssid)).
    Replace('{{BANDA}}', (Protect-Html $current.band)).
    Replace('{{RADIO}}', (Protect-Html $current.radio)).
    Replace('{{AUTH}}', (Protect-Html $current.auth_mode)).
    Replace('{{CIPHER}}', (Protect-Html $current.cipher)).
    Replace('{{SECLEVEL}}', (Protect-Html $secLevel)).
    Replace('{{DRIVER}}', (Protect-Html "$($driver.nome) $($driver.versao)")).
    Replace('{{RECS}}', $kpiRows).
    Replace('{{DATA}}', (Get-Date).ToString('s')).
    Replace('{{HOST}}', (Protect-Html $env:COMPUTERNAME)).
    Replace('{{VER}}', $ScriptVersion)
  $htmlPath = Join-Path $Root 'melhorar-wifi-pro-dashboard.html'
  Write-Utf8File -Path $htmlPath -Content $html
  Write-Host "HTML: $htmlPath" -ForegroundColor Green
}

Write-Host "`nPronto. Nenhuma configuracao foi alterada; aplique as recomendacoes no roteador e recolete para comparar." -ForegroundColor Cyan
exit 0
