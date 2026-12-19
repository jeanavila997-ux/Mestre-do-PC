<# 
 .SYNOPSIS
   Melhoria de desempenho Wi-Fi local — Mestre do PC.
 .DESCRIPTION
   Coleta dados da interface Wi-Fi, sugere melhorias de canal/largura,
   verifica driver e gera relatório JSON + dashboard HTML.
 .NOTES
   Use 127.0.0.1 para o launcher Mestre.
   Requer powershell 5.1+ e interface Wi-Fi visível no netsh.
#>

[CmdletBinding()]
param(
  [string]$Interface = 'Wi-Fi',
  [string]$OutJson = '',
  [switch]$GenerateDashboard,
  [switch]$SkipDriverCheck
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot

if (-not $OutJson) {
  $OutJson = Join-Path $Root 'dados-wifi-melhoria.json'
}

# --- Funções de coleta ---

function Get-WifiCurrent {
  param($Interface='Wi-Fi')
  try {
    $raw = netsh wlan show interfaces name="$Interface" 2>$null | Out-String
  } catch {
    $raw = netsh wlan show interfaces 2>$null | Out-String
  }
  $map = @{}
  foreach ($line in ($raw -split "`r?`n")) {
    if ($line -match '^\s*([^:]+)\s*:\s*(.+)\s*$') {
      $key = $matches[1].Trim()
      $val = $matches[2].Trim()
      $map[$key] = $val
    }
  }
  function Get-MapVal($needle) {
    foreach ($k in $map.Keys) {
      if ($k -match [regex]::Escape($needle)) { return $map[$k] }
    }
    return $null
  }
  $rssiVal = Get-MapVal 'Rssi'
  $signalVal = Get-MapVal 'Sinal'
  $bssidVal = Get-MapVal 'BSSID'
  $radioVal = Get-MapVal 'Tipo de rádio'
  $authVal = Get-MapVal 'Autenticação'
  $modeVal = Get-MapVal 'Modo de conexão'
  $basicVal = Get-MapVal 'Taxas básicas (Mbps)'
  $otherVal = Get-MapVal 'Outras taxas (Mbps)'
  $qosVal = Get-MapVal 'QoS MSCS Configurado'
  $qosAllowedVal = Get-MapVal 'Mapa QoS Permitido pela Políticas'

  $signalNum = if ($signalVal -match '(\d+)') { [int]$Matches[1] } else { 0 }
  $rssiNum = if ($rssiVal) { if ($rssiVal -match '(-?\d+)') { $Matches[1] } else { '' } } else { '' }
  $rxMbps = if ($map['Taxa de recepção (Mbps)'] -match '(\d+)') { [int]$Matches[1] } else { 0 }
  $txMbps = if ($map['Taxa de transmissão (Mbps)'] -match '(\d+)') { [int]$Matches[1] } else { 0 }
  $qoSConfigured = if ($qosVal) { $qosVal } else { '0' }
  $qosAllowed = if ($qosAllowedVal) { $qosAllowedVal } else { '' }

  $result = [pscustomobject]@{
    Raw              = $raw
    SSID             = $map['SSID']
    BSSID            = $bssidVal
    Band             = $map['Banda']
    Channel          = if ($map['Canal']) { [int]$map['Canal'] } else { 0 }
    SignalPercent    = $signalNum
    RSSI             = $rssiNum
    RxMbps           = $rxMbps
    TxMbps           = $txMbps
    Radio            = $radioVal
    AuthMode         = $authVal
    ConnectionMode   = $modeVal
    BasicRateSet     = $basicVal
    OtherRateSet     = $otherVal
    'QoS MSCS Configurado' = $qoSConfigured
    'Mapas QoS Permitidos' = $qosAllowed
  }
  return $result
}

function Get-NearbyWifiChannels {
  try {
    $raw = netsh wlan show networks mode=bssid 2>$null | Out-String
  } catch {
    return $null
  }
  $channels = @()
  foreach ($line in ($raw -split "`r?`n")) {
    if ($line -match '^\s*Canal\s*:\s*(\d+)\s*$') {
      $channels += [int]$matches[1]
    }
  }
  return $channels | Sort-Object -Unique
}

function Get-Recommendation {
  param($CurrentChannel, $NearbyChannels)
  $chan5NonDFS = 36,40,44,48,149,153,157,161,165
  $chan5DFS = 52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144
  $isDFS = $chan5DFS -contains $CurrentChannel
  $target = if ($isDFS) {
    $candidates = $chan5NonDFS | Where { $_ -lt 52 }
    if ($candidates.Count -gt 0) {
      $best = ($candidates | ForEach-Object {
        $occ = ($NearbyChannels | Where { $_ -eq $_ }).Count
        [pscustomobject]{ Channel = $_; Occupied = $occ }
      } | Sort-Object Occupied | Select-Object -First 1)
      if ($best) { $best.Channel } else { 36 }
    } else {
      $candidates2 = $chan5NonDFS | Where { $_ -ge 149 }
      if ($candidates2.Count -gt 0) {
        $best2 = ($candidates2 | ForEach-Object {
          $occ = ($NearbyChannels | Where { $_ -eq $_ }).Count
          [pscustomobject]{ Channel = $_; Occupied = $occ }
        } | Sort-Object Occupied | Select-Object -First 1)
        if ($best2) { $best2.Channel } else { 149 }
      } else { 149 }
    }
  } else {
    if ($NearbyChannels.Count -gt 0) {
      $occurrence = @{}
      foreach ($c in $NearbyChannels) {
        if (-not $occurrence[$c]) { $occurrence[$c] = 0 }
        $occurrence[$c]++
      }
      $best = $chan5NonDFS | Where { $occurrence.ContainsKey($_) } | Sort-Object { $occurrence[$_] } | Select-Object -First 1
      if ($best) { $best } else { $chan5NonDFS[0] }
    } else {
      149
    }
  }
  return $target
}

# --- Coleta principal ---
Write-Host "=== Melhoria Wi-Fi Local ===" -ForegroundColor Cyan
Write-Host "Interface: $Interface" -ForegroundColor White

$current = Get-WifiCurrent $Interface
if (-not $current.SSID) {
  Write-Error "Não foi possível obter dados da interface $Interface"
  return
}

Write-Host "SSID      : $($current.SSID)" -ForegroundColor White
Write-Host "Banda     : $($current.Band)" -ForegroundColor White
Write-Host "Canal     : $($current.Channel)" -ForegroundColor White
Write-Host "Sinal     : $($current.SignalPercent)%" -ForegroundColor White
Write-Host "RSSI      : $($current.RSSI) dBm" -ForegroundColor White
Write-Host "Taxa Rx   : $($current.RxMbps) Mbps" -ForegroundColor White
Write-Host "Taxa Tx   : $($current.TxMbps) Mbps" -ForegroundColor White
Write-Host "Rádio     : $($current.Radio)" -ForegroundColor White
Write-Host "Autêntica : $($current.AuthMode)" -ForegroundColor White

# Collect nearby networks for channel recommendation
Write-Host "`nColetando redes vizinhas..." -ForegroundColor White
$nearby = Get-NearbyWifiChannels
if ($nearby) {
  Write-Host "Redes vizinhas encontradas: $($nearby.Count)" -ForegroundColor Gray
  $nearby | ForEach-Object { Write-Host "  Canal $_" -ForegroundColor Gray }
} else {
  Write-Host "Não foi possível listar redes vizinhas." -ForegroundColor Yellow
}

# --- Recommendations ---
Write-Host "`n=== Recomendações de Melhoria ===" -ForegroundColor Cyan

# Channel recommendation
$recChannel = if ($nearby) { Get-Recommendation $current.Channel $nearby } else { 149 }

if ($recChannel -ne $current.Channel) {
  Write-Host "📡 Canal sugerido: $recChannel (atual: $($current.Channel))" -ForegroundColor Yellow
  Write-Host "   Motivo: Menor sobreposição / evitar DFS" -ForegroundColor Gray
} else {
  Write-Host "✅ Canal atual $($current.Channel) está bem otimizado" -ForegroundColor Green
}

# Width recommendation
if ($current.Radio -match 'ax|ac') {
  if ($current.Channel -eq 149 -or $current.Channel -eq 153 -or $current.Channel -eq 157 -or $current.Channel -eq 161) {
    Write-Host "📏 Largura recomendada: 160 MHz (canal $recChannel)" -ForegroundColor Yellow
    Write-Host "   Aproveita o padrão 160MHz do seu adaptador AX1650i" -ForegroundColor Gray
  } else {
    Write-Host "📏 Largura atual provável: 80 MHz (canal $($current.Channel) não é centro de 160MHz)" -ForegroundColor Green
  }
} else {
  Write-Host "📏 Largura: compatível com 80MHz (adapter Wi-Fi 5/4)" -ForegroundColor Gray
}

# Driver check
if (-not $SkipDriverCheck) {
  Write-Host "`n=== Verificação de Driver ===" -ForegroundColor Cyan
  $driverInfo = $current.Radio
  Write-Host "Adapter: $driverInfo" -ForegroundColor White
  try {
    $drRaw = netsh wlan show drivers 2>$null | Out-String
    if ($drRaw) {
      if ($drRaw -match 'Version\s*:\s*([\d.]+)') {
        $ver = $Matches[1]
        Write-Host "Versão do driver: $ver" -ForegroundColor White
        if ($ver -like '24.*') {
          Write-Host "✅ Driver parece estar atualizado" -ForegroundColor Green
        } else {
          Write-Host "⚠️ Verifique se há versão mais recente no site da Intel/Killer" -ForegroundColor Yellow
        }
      }
    }
  } catch {
    Write-Host "Não foi possível ler versão do driver" -ForegroundColor Yellow
  }
}

# QoS recommendation
$qosVal = $current.'QoS MSCS Configurado'
if ($qosVal -eq '0') {
  Write-Host "⚙️ QoS MSCS: Desativado (valor 0)" -ForegroundColor Yellow
  Write-Host "   Considere ativar QoS no roteador para priorizar tráfego VoIP/Streaming" -ForegroundColor Gray
} else {
  Write-Host "⚙️ QoS MSCS: $qosVal" -ForegroundColor Green
}

# --- Output JSON ---
Write-Host "`n=== Gerando JSON de saída ===" -ForegroundColor Cyan

# Build JSON manually as a string, carefully avoiding null keys
# We'll use ConvertTo-Json on pscustomobjects, ensuring all values are non-null

$metaObj = [pscustomobject]@{
  geradoEm = (Get-Date).ToString('s')
  host     = $env:COMPUTERNAME
  script   = $PSCommandPath
  interface = $Interface
}

$currentObj = [pscustomobject]@{
  ssid             = $current.SSID
  bssid            = $current.BSSID
  band             = $current.Band
  channel          = $current.Channel
  signal_percent   = $current.SignalPercent
  rssi             = $current.RSSI
  rx_mbps          = $current.RxMbps
  tx_mbps          = $current.TxMbps
  radio            = $current.Radio
  auth_mode        = $current.AuthMode
  connection_mode  = $current.ConnectionMode
  basic_rate_mbps  = $current.BasicRateSet
  other_rate_mbps  = $current.OtherRateSet
  qos_configured   = $qoSConfigured
  qos_allowed      = $qosAllowed
}

$recsObj = [pscustomobject]@{
  suggested_channel = $recChannel
  current_channel   = $current.Channel
  width_recommendation = if ($current.Radio -match 'ax|ac' -and ($current.Channel -eq 149 -or $current.Channel -eq 153 -or $current.Channel -eq 157 -or $current.Channel -eq 161)) {
    '160MHz'
  } else { '80MHz' }
  qos_status = if ($qosVal -eq '0') { 'desativado' } else { 'ativo' }
  driver_ok = if ($driverInfo) { if ($driverInfo -like '24*') { 'atualizado' } else { 'verificar' } } else { 'verificar' }
}

$nearbyList = if ($nearby) { $nearby } else { @() }
  $hostObj = [pscustomobject]@{
    computername = $env:COMPUTERNAME
    username     = $env:USERNAME
  }

  $jsonObj = [pscustomobject]@{
    meta = $metaObj
    current = $currentObj
    nearby = $nearbyList
    recommendations = $recsObj
    host = $hostObj
  }

# Convert to JSON - use ConvertTo-Json with care
try {
  $jsonStr = $jsonObj | ConvertTo-Json -Depth 6
  # Post-check: if JSON has issues, write fallback
  Set-Content -Path $OutJson -Encoding UTF8NoBom -Force -Value $jsonStr
  Write-Host "JSON salvo em: $OutJson" -ForegroundColor Green
} catch {
  Write-Error "Erro ao gerar JSON: $_"
  # Fallback: minimal JSON
  $fallback = [pscustomobject]@{
    meta = [pscustomobject]@{
      geradoEm = (Get-Date).ToString('s')
      host     = $env:COMPUTERNAME
      script   = $PSCommandPath
      interface = $Interface
    }
    current = [pscustomobject]@{
      ssid = $current.SSID
      channel = $current.Channel
    }
  }
  $fallback | ConvertTo-Json -Depth 3 | Set-Content -Path $OutJson -Encoding UTF8NoBom -Force
}

# --- Dashboard HTML (opcional) ---
if ($GenerateDashboard) {
  Write-Host "`n=== Gerando dashboard HTML ===" -ForegroundColor Cyan
  $htmlPath = Join-Path $Root 'melhorar-wifi-dashboard.html'
  # Build HTML content as a string variable
  # Use a heredoc with `@"` at the very start of the line
  # Since PowerShell requires `@"` at column 0, we'll write the file differently
  
  # Write the dashboard using Out-File with a here-content approach
  # We'll construct the HTML in parts to avoid heredoc issues
  
  $htmlContent = "
  <!DOCTYPE html>
  <html lang='pt-BR'>
  <head>
    <meta charset='UTF-8' />
    <meta name='viewport' content='width=device-width, initial-scale=1' />
    <title>Melhoria Wi-Fi — Mestre do PC</title>
    <link rel='preconnect' href='https://fonts.googleapis.com' />
    <link rel='preconnect' href='https://fonts.gstatic.com' crossorigin />
    <link href='https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Sora:wght@400;500;600;700&display=swap' rel='stylesheet' />
    <style>
      :root { --bg: #050b12; --panel: #0b1520; --panel2: #0f1c2a; --line: #1c3347; --text: #e8f1f8; --muted: #8aa0b5; --cyan: #00d4ff; --cyan-dim: rgba(0, 212, 255, 0.12); --green: #3ddc97; --amber: #f5b942; --rose: #ff6b8a; --radius: 14px; }
      * { box-sizing: border-box; } html, body { margin: 0; min-height: 100%; } body { font-family: Sora, system-ui, sans-serif; background: radial-gradient(1200px 600px at 10% -10%, rgba(0, 212, 255, 0.12), transparent 55%), radial-gradient(900px 500px at 100% 0%, rgba(61, 220, 151, 0.08), transparent 50%), var(--bg); color: var(--text); } code, pre, .mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; } #root { min-height: 100vh; } .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.85rem; margin: 1rem 0; } .kpi { background: linear-gradient(180deg, var(--panel2), var(--panel)); border: 1px solid var(--line); border-radius: var(--radius); padding: 1rem; } .kpi strong { color: var(--cyan); display: block; font-size: 0.85rem; margin-bottom: 0.4rem; } .kpi .value { font-family: 'IBM Plex Mono'; font-size: 1.8rem; color: var(--text); } .section { margin: 2rem 0; } .section h2 { color: var(--cyan); border-bottom: 1px solid var(--line); padding-bottom: 0.5rem; margin-bottom: 1rem; } .rec { background: var(--panel2); border-left: 4px solid var(--amber); padding: 0.8rem; margin: 0.5rem 0; border-radius: 0 var(--radius) var(--radius) 0; }
    </style>
  </head>
  <body>
    <div style='max-width: 1200px; margin: 0 auto; padding: 2rem;'>
      <h1>📊 Melhoria Wi-Fi Local</h1>
      <div class='kpis'>
        <div class='kpi'><strong>Sinal</strong><div class='value'>" + $current.SignalPercent + "%</div></div>
        <div class='kpi'><strong>Taxa Rx</strong><div class='value'>" + $current.RxMbps + " Mbps</div></div>
        <div class='kpi'><strong>Taxa Tx</strong><div class='value'>" + $current.TxMbps + " Mbps</div></div>
        <div class='kpi'><strong>Canal</strong><div class='value'>Channel " + $current.Channel + " → Sugerido: " + $recChannel + "</div></div>
      </div>
      <div class='section'><h2>Dados atuais</h2><p><strong>SSID:</strong> " + $current.SSID + "</p><p><strong>Banda:</strong> " + $current.Band + "</p><p><strong>RSSI:</strong> " + $current.RSSI + " dBm</p><p><strong>Rádio:</strong> " + $current.Radio + "</p><p><strong>Autenticação:</strong> " + $current.AuthMode + "</p></div>
      <div class='section'><h2>Recomendações</h2><div class='rec'><strong>Canal</strong><span>Sugerido: <code>" + $recChannel + "</code> (atual: " + $current.Channel + ")</span></div><div class='rec'><strong>Largura</strong><span>" + ($current.Radio -match 'ax|ac' -and ($current.Channel -eq 149 -or $current.Channel -eq 153 -or $current.Channel -eq 157 -or $current.Channel -eq 161) ? '160 MHz' : '80 MHz') + "</span></div><div class='rec'><strong>QoS</strong><span>" + ($qosVal -eq '0' ? 'Desativado no adaptativo — ative no roteador' : 'Ativo') + "</span></div></div>
      <footer style='margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.85rem;'>Dados coletados em " + (Get-Date).ToString('s') + " · Host: " + $env:COMPUTERNAME + " · Script: " + $PSCommandPath + "</footer>
    </div>
  </body>
  </html>"
  
  # Write the HTML file
  # Use Out-File with -Encoding UTF8NoBom
  # The `$htmlContent` variable contains the full HTML, we just need to write it
  # But we need to be careful: PowerShell variable expansion inside double-quoted strings
  # works fine, the issue is only with `@"` heredocs
  
  try {
    $htmlContent | Out-File -FilePath $htmlPath -Encoding UTF8NoBom -Force
    Write-Host "Dashboard salvo em: $htmlPath" -ForegroundColor Green
  } catch {
    Write-Warning "Não foi possível gerar dashboard HTML: $_"
  }
}

Write-Host "`n=== Pronto ===" -ForegroundColor Cyan
Write-Host "1. Revise o JSON: $OutJson" -ForegroundColor White
Write-Host "2. Aplique as alterações no painel do seu roteador (canal, largura 80/160 MHz, QoS)." -ForegroundColor White
Write-Host "3. Atualize o driver da placa Killer Wi-Fi 6 se houver versão mais recente." -ForegroundColor White
Write-Host "4. Recolete dados após mudanças para comparar antes/depois." -ForegroundColor Gray
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUWh8Ev88qUdu/NZAGTgRMMWkY
# M6ugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUEPpjiwTU2gHaHjjxuIdlNRoUD+EwDQYJKoZI
# hvcNAQEBBQAEggEAzt5abKAJvbJoHjE5dwrwczJNZT+GeClL9Y3BRY44brYcTaxW
# Kuo70vS1BZ/5z5hyq1z+rU7naJjWpm75i2VTkoklTzoo2U2kTaVcOEa8YwEIhoE+
# aaDMqddSnK0VEUR8Ouj1YPdgDDu+tJ/4875rSidkl5puRyXiLl9THVUBPKpB8Lyr
# MJvgtpiJLxcdaP2a9D5ELUCrsccvRwWo4j//Fz8gcWzZ5AZIU4De7zaWg866pwQB
# g8qi7Ac/1l7zOqK/7AmWIH73xjmKBTQcFUoBivUmdqVql6P6DM/3MCKoS91qYu87
# PQHL+0vGquXB9HTjVhV/syg2c8Lj/TBIA3QupA==
# SIG # End signature block
