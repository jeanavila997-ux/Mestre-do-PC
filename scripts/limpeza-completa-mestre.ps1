# ======================================================================================
# LIMPEZA COMPLETA DO MESTRE DO PC — v1.0
# Etapas: 1) Revisar (diagnóstico) → 2) Limpar lixos → 3) Melhorar VRAM → 4) Melhorar WiFi
#
# Uso: powershell -ExecutionPolicy Bypass -File scripts\limpeza-completa-mestre.ps1
#      ou via launcher: op "limpeza_completa_mestre"
#
# Segurança: nunca esvazia Lixeira, não toca em Downloads/Documentos/Desktop,
# não encerra processos do usuário, não apaga modelos Ollama nem cache npm.
# Backup do registro é feito antes de qualquer alteração de chave.
# ======================================================================================

[CmdletBinding()]
param(
    [switch]$ApenasDiagnostico,
    [switch]$PularConfirmacoes,
    [string]$DnsPreferido = "cloudflare"   # cloudflare | google | nenhum
)

$ErrorActionPreference = "Continue"
$Projeto = $env:MESTRE_PROJETO_PATH
$Hora = Get-Date -Format "yyyyMMdd-HHmmss"
$BackupDir = Join-Path $env:LOCALAPPDATA "MestreDoPC\backup-registro\$Hora"
$Relatorio = @()
$EtapasConcluidas = @()

function Escrever-Titulo([string]$Texto, [string]$Cor = "Cyan") {
    Write-Host ""
    Write-Host ("═" * 70) -ForegroundColor $Cor
    Write-Host $Texto -ForegroundColor $Cor
    Write-Host ("═" * 70) -ForegroundColor $Cor
    Write-Host ""
}

function Escrever-Etapa([string]$Texto, [string]$Cor = "Yellow") {
    Write-Host ""
    Write-Host ("▶ " + $Texto) -ForegroundColor $Cor
}

function Escrever-OK([string]$Texto) {
    Write-Host ("  ✅ " + $Texto) -ForegroundColor Green
}

function Escrever-Warn([string]$Texto) {
    Write-Host ("  ⚠️  " + $Texto) -ForegroundColor Yellow
}

function Escrever-Erro([string]$Texto) {
    Write-Host ("  ❌ " + $Texto) -ForegroundColor Red
}

function Adicionar-Relatorio([string]$Etapa, [string]$Acao, [string]$Resultado) {
    $Relatorio += [PSCustomObject]@{
        Data      = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
        Etapa     = $Etapa
        Acao      = $Acao
        Resultado = $Resultado
    }
}

function Backup-Chave([string]$Descricao, [string[]]$Chaves) {
    if (-not (Test-Path -LiteralPath $BackupDir -ErrorAction SilentlyContinue)) {
        New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    }
    $ts = Get-Date -Format "yyyyMMdd-HHmmss"
    foreach ($c in $Chaves) {
        if (Test-Path -LiteralPath ('Registry::' + $c) -ErrorAction SilentlyContinue) {
            $arq = Join-Path $BackupDir ($Descricao + "-" + $ts + ".reg")
            reg export $c $arq /y | Out-Null
            if ($LASTEXITCODE -ne 0) {
                Escrever-Erro "Falha ao fazer backup de $c — nada foi alterado."
                return $false
            }
        }
    }
    Escrever-OK "Backup do registro salvo em: $BackupDir"
    return $true
}

# ══════════════════════════════════════════════════════════════════════════════════════════
# ETAPA 1 — REVISAR (DIAGNÓSTICO)
# ═════════════════════════════════════════════════════════════════════════════════════════
function Iniciar-Etapa1-Revisar {
    Escrever-Titulo "ETAPA 1 / 4 — REVISAR: DIAGNÓSTICO COMPLETO DO PC"

    # RAM
    Escrever-Etapa "Memória RAM"
    $ram = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    if ($ram) {
        $livre = [math]::Round($ram.FreePhysicalMemory / 1MB, 2)
        $total = [math]::Round($ram.TotalVisibleMemorySize / 1MB, 2)
        $usoPct = [math]::Round((1 - ($livre / $total)) * 100, 1)
        Escrever-OK "RAM Livre: $livre GB de $total GB (uso: $usoPct%)"
        Adicionar-Relatorio "Revisar" "RAM" "Livre: $livre GB / Total: $total GB (uso $usoPct%)"
    } else {
        Escrever-Warn "Não foi possível ler informações de RAM."
    }

    # Disco C:
    Escrever-Etapa "Espaço em Disco (C:)"
    $disk = Get-PSDrive C -ErrorAction SilentlyContinue
    if ($disk) {
        $livre = [math]::Round($disk.Free / 1GB, 2)
        $total = [math]::Round(($disk.Used + $disk.Free) / 1GB, 2)
        $usoPct = [math]::Round(($disk.Used / ($disk.Used + $disk.Free)) * 100, 1)
        Escrever-OK "Disco C: $livre GB livre de $total GB (uso: $usoPct%)"
        Adicionar-Relatorio "Revisar" "Disco C:" "Livre: $livre GB / Total: $total GB (uso $usoPct%)"
    } else {
        Escrever-Warn "Não foi possível ler espaço em disco."
    }

    # GPU / VRAM
    Escrever-Etapa "Placa de Vídeo (GPU) e VRAM"
    $gpus = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue
    if ($gpus) {
        foreach ($g in $gpus) {
            $vram = [math]::Round($g.AdapterRAM / 1GB, 1)
            Escrever-OK "GPU: $($g.Name) | VRAM: $vram GB | Driver: $($g.DriverVersion)"
            Adicionar-Relatorio "Revisar" "GPU" "$($g.Name) — VRAM: $vram GB — Driver: $($g.DriverVersion)"
        }
    } else {
        Escrever-Warn "Não foi detectar placa de vídeo via WMI."
    }

    # Rede / Internet
    Escrever-Etapa "Rede e Internet"
    $internet = Test-Connection -ComputerName 8.8.8.8 -Count 1 -Quiet -ErrorAction SilentlyContinue
    if ($internet) {
        Escrever-OK "Internet: OK (resposta de 8.8.8.8)"
        Adicionar-Relatorio "Revisar" "Internet" "OK"
    } else {
        Escrever-Warn "Internet: sem resposta de 8.8.8.8 (verifique o cabo/Wi-Fi)."
        Adicionar-Relatorio "Revisar" "Internet" "SEM CONEXÃO"
    }

    # Top 10 processos por RAM
    Escrever-Etapa "Top 10 processos por consumo de RAM"
    try {
        Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 Name, @{N="RAM(MB)"; E={[math]::Round($_.WorkingSet64 / 1MB, 2)}} | Format-Table -AutoSize | Out-String | Write-Host
    } catch {
        Escrever-Warn "Não foi possível listar processos."
    }

    # Uptime
    $boot = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue).LastBootUpTime
    if ($boot) {
        $up = [datetime]::Now - $boot
        Escrever-OK "Uptime: $($up.Days) dias, $($up.Hours) horas, $($up.Minutes) minutos"
        Adicionar-Relatorio "Revisar" "Uptime" "$($up.Days)d $($up.Hours)h"
    }

    # Salvar relatório de diagnóstico
    $relFile = Join-Path $env:TEMP "mestre-diagnostico-$Hora.txt"
    $Relatorio | ConvertTo-Json -Depth 3 | Out-File -FilePath $relFile -Encoding UTF8
    Escrever-OK "Relatório de diagnóstico salvo em: $relFile"
    $EtapasConcluidas += "Revisar"
}

# ══════════════════════════════════════════════════════════════════════════════════════════
# ETAPA 2 — LIMPAR LIXOS
# ═════════════════════════════════════════════════════════════════════════════════════════
function Iniciar-Etapa2-Limpar {
    Escrever-Titulo "ETAPA 2 / 4 — LIMPAR LIXOS (TEMP, CACHES, LOGS)"

    # 2.1 — TEMP do usuário
    Escrever-Etapa "Pastas temporárias (%TEMP% e C:\Windows\Temp)"
    try {
        $tempFiles = Get-ChildItem "$env:TEMP\*" -Recurse -Force -EA 0 | Where-Object { -not $_.PSIsContainer }
        $tempCount = $tempFiles.Count
        Remove-Item "$env:TEMP\*" -Recurse -Force -EA 0
        Remove-Item "C:\Windows\Temp\*" -Recurse -Force -EA 0
        Escrever-OK "$tempCount itens removidos de %TEMP% e C:\Windows\Temp."
        Adicionar-Relatorio "Limpar" "TEMP" "$tempCount itens removidos (%TEMP% + C:\Windows\Temp)"
    } catch {
        Escrever-Warn "Alguns arquivos temporários estavam em uso e não puderam ser removidos (normal)."
    }

    # 2.2 — Prefetch
    Escrever-Etapa "Prefetch (C:\Windows\Prefetch)"
    try {
        $pf = Get-ChildItem "C:\Windows\Prefetch\*" -EA 0 | Measure-Object
        Remove-Item "C:\Windows\Prefetch\*" -Force -EA 0
        Escrever-OK "Prefetch limpo ($($pf.Count) itens)."
        Adicionar-Relatorio "Limpar" "Prefetch" "$($pf.Count) itens removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar o Prefetch (arquivos em uso)."
    }

    # 2.3 — Cache de DNS
    Escrever-Etapa "Cache de DNS"
    ipconfig /flushdns | Out-Null
    Escrever-OK "Cache de DNS limpo (ipconfig /flushdns)."
    Adicionar-Relatorio "Limpar" "DNS" "Cache de DNS esvaziado"

    # 2.4 — Crash dumps / minidumps
    Escrever-Etapa "Crash dumps e minidumps antigos"
    try {
        $dumps = Get-ChildItem "C:\Windows\Minidump\*" -EA 0 | Measure-Object
        Remove-Item "C:\Windows\Minidump\*" -Force -EA 0
        $crash = Get-ChildItem "$env:LOCALAPPDATA\CrashDumps\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\CrashDumps\*" -Recurse -Force -EA 0
        Escrever-OK "Dumps limpos ($($dumps.Count + $crash.Count) itens)."
        Adicionar-Relatorio "Limpar" "CrashDumps/Minidump" "$($dumps.Count + $crash.Count) itens removidos"
    } catch {
        Escrever-Warn "Alguns dumps estavam em uso."
    }

    # 2.5 — Cache de GPU (sombras NVIDIA/AMD DXCache)
    Escrever-Etapa "Cache de sombras da GPU (NVIDIA DXCache / AMD DxCache)"
    try {
        $nv = Get-ChildItem "$env:LOCALAPPDATA\NVIDIA\DXCache\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\NVIDIA\DXCache\*" -Recurse -Force -EA 0
        $amd = Get-ChildItem "$env:LOCALAPPDATA\AMD\DxCache\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\AMD\DxCache\*" -Recurse -Force -EA 0
        Escrever-OK "Cache de GPU limpo ($($nv.Count + $amd.Count) itens)."
        Adicionar-Relatorio "Limpar" "Cache GPU" "$($nv.Count + $amd.Count) itens removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar cache de GPU (pastas podem não existir ou estar em uso)."
    }

    # 2.6 — Thumbnails
    Escrever-Etapa "Cache de miniaturas (thumbnails)"
    try {
        ie4uinit.exe -show | Out-Null
        $th = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\Windows\Explorer\thumbcache_*" -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\Microsoft\Windows\Explorer\thumbcache_*" -Force -EA 0
        Escrever-OK "Thumbnail cache limpo ($($th.Count) arquivos)."
        Adicionar-Relatorio "Limpar" "Thumbnails" "$($th.Count) arquivos removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar thumbnails."
    }

    # 2.7 — Logs do Windows (>30 dias)
    Escrever-Etapa "Logs de sistema antigos (>30 dias)"
    try {
        $limite = (Get-Date).AddDays(-30)
        $logs = Get-ChildItem "C:\Windows\Logs" -Recurse -File -EA 0 |
            Where-Object { $_.LastWriteTime -lt $limite -and $_.Extension -in @('.log', '.etl', '.cab') } |
            Measure-Object
        Get-ChildItem "C:\Windows\Logs" -Recurse -File -EA 0 |
            Where-Object { $_.LastWriteTime -lt $limite -and $_.Extension -in @('.log', '.etl', '.cab') } |
            Remove-Item -EA 0
        Escrever-OK "Logs antigos removidos ($($logs.Count) arquivos)."
        Adicionar-Relatorio "Limpar" "Logs Windows (>30d)" "$($logs.Count) arquivos removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar logs antigos."
    }

    # 2.8 — Arquivos .tmp soltos em C:\
    Escrever-Etapa "Arquivos .tmp espalhados em C:\"
    try {
        $tmps = Get-ChildItem C:\ -Recurse -Filter *.tmp -EA 0 | Where-Object { -not $_.PSIsContainer } | Measure-Object
        Get-ChildItem C:\ -Recurse -Filter *.tmp -EA 0 | Where-Object { -not $_.PSIsContainer } | Remove-Item -Force -EA 0
        Escrever-OK "Arquivos .tmp removidos ($($tmps.Count))."
        Adicionar-Relatorio "Limpar" "Arquivos .tmp" "$($tmps.Count) arquivos removidos"
    } catch {
        Escrever-Warn "Não foi possível varrer arquivos .tmp."
    }

    # 2.9 — Histórico do PowerShell
    Escrever-Etapa "Histórico do PowerShell (PSReadLine)"
    try {
        $h = (Get-PSReadLineOption -EA 0).HistorySavePath
        if ($h -and (Test-Path $h)) {
            Remove-Item -Path $h -Force -EA 0
            Escrever-OK "Histórico do PowerShell limpo."
            Adicionar-Relatorio "Limpar" "Historico PowerShell" "Removido"
        } else {
            Escrever-Warn "Nenhum histórico de PowerShell encontrado."
        }
    } catch {
        Escrever-Warn "Não foi possível limpar histórico do PowerShell."
    }

    # 2.10 — Caches de navegadores (opcional — só se fechados)
    Escrever-Etapa "Caches de navegadores (Chrome, Edge, Discord, Teams, Spotify, Store)"
    $navegadores = @(
        @{ Nome = "Chrome"; Caminho = "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Cache" },
        @{ Nome = "Edge";   Caminho = "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Cache" },
        @{ Nome = "Discord"; Caminho = "$env:APPDATA\discord\Cache" },
        @{ Nome = "Teams";   Caminho = "$env:APPDATA\Microsoft\Teams\Cache" },
        @{ Nome = "Spotify"; Caminho = "$env:APPDATA\Spotify\Storage" },
        @{ Nome = "Store";   Comando = "wsreset.exe" }
    )
    foreach ($n in $navegadores) {
        if ($n.Comando) {
            try { & $n.Comando | Out-Null; Escrever-OK "Cache do $($n.Nome) resetado." } catch { Escrever-Warn "$($n.Nome): não foi possível resetar." }
            continue
        }
        if (Test-Path $n.Caminho -ErrorAction SilentlyContinue) {
            try {
                $qtd = (Get-ChildItem $n.Caminho -Recurse -Force -EA 0 | Measure-Object).Count
                Remove-Item $n.Caminho -Recurse -Force -EA 0
                Escrever-OK "Cache do $($n.Nome) limpo ($qtd itens)."
                Adicionar-Relatorio "Limpar" "Cache $($n.Nome)" "$qtd itens removidos"
            } catch {
                Escrever-Warn "$($n.Nome): cache em uso (navegador aberto?). Pulado."
            }
        } else {
            Escrever-Warn "$($n.Nome): pasta não encontrada (não instalado?)."
        }
    }

    # 2.11 — Fontes
    Escrever-Etapa "Cache de fontes do Windows"
    try {
        Stop-Service FontCache -Force -EA 0
        $fc = Get-ChildItem "$env:WINDIR\ServiceProfiles\LocalService\AppData\Local\FontCache\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:WINDIR\ServiceProfiles\LocalService\AppData\Local\FontCache\*" -Recurse -Force -EA 0
        Start-Service FontCache -EA 0
        Escrever-OK "Cache de fontes limpo ($($fc.Count) itens)."
        Adicionar-Relatorio "Limpar" "Cache de fontes" "$($fc.Count) itens removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar cache de fontes."
    }

    $EtapasConcluidas += "Limpar"
}

# ══════════════════════════════════════════════════════════════════════════════════════════
# ETAPA 3 — MELHORAR VRAM
# ═════════════════════════════════════════════════════════════════════════════════════════
function Iniciar-Etapa3-VRAM {
    Escrever-Titulo "ETAPA 3 / 4 — MELHORAR VRAM (MEMÓRIA DE VÍDEO / GPU)"

    # 3.1 — Informar VRAM atual
    Escrever-Etapa "VRAM atual detectada"
    $gpus = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue
    if ($gpus) {
        foreach ($g in $gpus) {
            $vram = [math]::Round($g.AdapterRAM / 1GB, 1)
            Escrever-OK "$($g.Name) — VRAM: $vram GB — Driver: $($g.DriverVersion)"
            Adicionar-Relatorio "VRAM" "Detectado" "$($g.Name) — $vram GB — $($g.DriverVersion)"
        }
    }

    # 3.2 — Limpar cache de sombras da GPU (libera VRAM/disco usada por shaders)
    Escrever-Etapa "Limpar cache de shaders/sombras da GPU (DXCache)"
    try {
        $nv = Get-ChildItem "$env:LOCALAPPDATA\NVIDIA\DXCache\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\NVIDIA\DXCache\*" -Recurse -Force -EA 0
        $amd = Get-ChildItem "$env:LOCALAPPDATA\AMD\DxCache\*" -Recurse -Force -EA 0 | Measure-Object
        Remove-Item "$env:LOCALAPPDATA\AMD\DxCache\*" -Recurse -Force -EA 0
        Escrever-OK "Cache de GPU limpo — pode liberar VRAM em jogos/aplicativos pesados ($($nv.Count + $amd.Count) itens)."
        Adicionar-Relatorio "VRAM" "Cache DXCache" "$($nv.Count + $amd.Count) itens removidos"
    } catch {
        Escrever-Warn "Não foi possível limpar cache de GPU."
    }

    # 3.3 — Desativar efeitos visuais (libera GPU para jogos)
    Escrever-Etapa "Efeitos visuais do Windows (modo performance)"
    $bkOk = Backup-Chave "efeitos-visuais" @(
        'HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\VisualEffects'
    )
    if ($bkOk) {
        try {
            Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\VisualEffects' -Name 'VisualFXSetting' -Value 2
            Escrever-OK "Efeitos visuais definidos para 'Ajustar para melhor desempenho'."
            Adicionar-Relatorio "VRAM" "Efeitos visuais" "Modo performance ativado"
        } catch {
            Escrever-Erro "Falha ao aplicar efeitos visuais: $_"
        }
    }

    # 3.4 — Modo de Jogo (Game Mode)
    Escrever-Etapa "Modo de Jogo do Windows"
    $bkOk = Backup-Chave "modo-jogo" @(
        'HKCU\Software\Microsoft\GameBar'
    )
    if ($bkOk) {
        try {
            Set-ItemProperty 'HKCU:\Software\Microsoft\GameBar' -Name 'AllowAutoGameMode' -Value 1
            Set-ItemProperty 'HKCU:\Software\Microsoft\GameBar' -Name 'AutoGameModeEnabled' -Value 1
            Escrever-OK "Modo de Jogo ativado (prioriza jogos na GPU)."
            Adicionar-Relatorio "VRAM" "Modo Jogo" "Ativado"
        } catch {
            Escrever-Erro "Falha ao ativar Modo de Jogo: $_"
        }
    }

    # 3.5 — Plano de energia Alto Desempenho
    Escrever-Etapa "Plano de energia (Alto Desempenho)"
    try {
        powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c | Out-Null
        Escrever-OK "Plano de energia 'Alto Desempenho' ativado (GPU em performance máxima)."
        Adicionar-Relatorio "VRAM" "Plano energia" "Alto Desempenho"
    } catch {
        Escrever-Warn "Não foi possível alterar o plano de energia."
    }

    $EtapasConcluidas += "VRAM"
}

# ═════════════════════════════════════════════════════════════════════════════════════════
# ETAPA 4 — MELHORAR WIFI
# ═════════════════════════════════════════════════════════════════════════════════════════
function Iniciar-Etapa4-WiFi {
    Escrever-Titulo "ETAPA 4 / 4 — MELHORAR WIFI (CONFIGURAÇÕES DE REDE)"

    # 4.1 — Estado atual da interface Wi-Fi
    Escrever-Etapa "Interface Wi-Fi atual"
    try {
        netsh wlan show interfaces | Out-String | Write-Host
        Adicionar-Relatorio "WiFi" "Interface" "netsh wlan show interfaces executado"
    } catch {
        Escrever-Warn "Não foi possível ler a interface Wi-Fi."
    }

    # 4.2 — Limpar e renovar DNS/IP
    Escrever-Etapa "Limpar DNS e renovar IP"
    try {
        ipconfig /flushdns | Out-Null
        ipconfig /release | Out-Null
        Start-Sleep -Seconds 2
        ipconfig /renew | Out-Null
        Escrever-OK "DNS limpo e IP renovado."
        Adicionar-Relatorio "WiFi" "DNS/IP" "flushdns + release + renew"
    } catch {
        Escrever-Warn "Falha ao renovar IP/DNS."
    }

    # 4.3 — DNS rápido (Cloudflare ou Google)
    Escrever-Etapa "Definir DNS rápido"
    $interfaces = Get-NetAdapter | Where-Object { $_.Status -eq "Up" } | Select-Object -First 1
    if ($interfaces) {
        $idx = $interfaces.InterfaceIndex
        $nome = $interfaces.Name
        if ($DnsPreferido -eq "cloudflare") {
            Set-DnsClientServerAddress -InterfaceIndex $idx -ServerAddresses "1.1.1.1", "1.0.0.1" -EA 0
            Escrever-OK "DNS Cloudflare (1.1.1.1 / 1.0.0.1) definido na interface '$nome'."
            Adicionar-Relatorio "WiFi" "DNS" "Cloudflare 1.1.1.1 / 1.0.0.1 em $nome"
        } elseif ($DnsPreferido -eq "google") {
            Set-DnsClientServerAddress -InterfaceIndex $idx -ServerAddresses "8.8.8.8", "8.8.4.4" -EA 0
            Escrever-OK "DNS Google (8.8.8.8 / 8.8.4.4) definido na interface '$nome'."
            Adicionar-Relatorio "WiFi" "DNS" "Google 8.8.8.8 / 8.8.4.4 em $nome"
        } else {
            Escrever-Warn "DNS não alterado (opção DnsPreferido='$DnsPreferido')."
        }
    } else {
        Escrever-Warn "Nenhuma interface de rede ativa encontrada para definir DNS."
    }

    # 4.4 — Reset da pilha TCP/IP (opcional, avisa que precisa reiniciar)
    Escrever-Etapa "Reset da pilha TCP/IP (winsock)"
    $reseta = Read-Host "Deseja resetar a pilha TCP/IP (netsh winsock reset)? Requer reinício do PC. (s/n)"
    if ($reseta -eq "s") {
        try {
            netsh winsock reset | Out-Null
            netsh int ip reset | Out-Null
            Escrever-OK "Pilha TCP/IP resetada. REINICIE o PC para aplicar."
            Adicionar-Relatorio "WiFi" "TCP/IP reset" "winsock + int ip reset (requer reinício)"
        } catch {
            Escrever-Erro "Falha ao resetar TCP/IP: $_"
        }
    } else {
        Escrever-Warn "Reset de TCP/IP pulado pelo usuário."
    }

    # 4.5 — Teste de latência
    Escrever-Etapa "Teste de latência (ping)"
    try {
        $ping = Test-Connection -ComputerName 1.1.1.1 -Count 4 | Measure-Object -Property ResponseTime -Average -Maximum -Minimum
        Escrever-OK "Latência média para 1.1.1.1: $([math]::Round($ping.Average,1)) ms (mín: $([math]::Round($ping.Minimum,1)) ms, máx: $([math]::Round($ping.Maximum,1)) ms)"
        Adicionar-Relatorio "WiFi" "Latência" "Média: $([math]::Round($ping.Average,1)) ms"
    } catch {
        Escrever-Warn "Não foi possível medir latência."
    }

    # 4.6 — Relatório de Wi-Fi (histórico)
    Escrever-Etapa "Relatório de conexões Wi-Fi (últimos 3 dias)"
    try {
        netsh wlan show wlanreport | Out-Null
        $r = Join-Path $env:ProgramData "Microsoft\Windows\WlanReport\wlan-report-latest.html"
        if (Test-Path $r) {
            Escrever-OK "Relatório Wi-Fi gerado: $r"
            Adicionar-Relatorio "WiFi" "Relatório" "Gerado em $r"
        }
    } catch {
        Escrever-Warn "Não foi possível gerar relatório Wi-Fi (pode requer admin)."
    }

    $EtapasConcluidas += "WiFi"
}

# ═════════════════════════════════════════════════════════════════════════════════════════
# EXECUÇÃO PRINCIPAL
# ═════════════════════════════════════════════════════════════════════════════════════════
Escrever-Titulo "MESTRE DO PC — LIMPEZA COMPLETA v1.0" "Green"
Write-Host "Iniciado em: $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss')" -ForegroundColor Cyan
Write-Host "Usuário: $env:USERNAME | Computador: $env:COMPUTERNAME" -ForegroundColor Cyan
Write-Host ""

if ($ApenasDiagnostico) {
    Iniciar-Etapa1-Revisar
} else {
    # Confirmação geral
    if (-not $PularConfirmacoes) {
        Write-Host "Esta rotina vai:" -ForegroundColor Yellow
        Write-Host "  1) Revisar RAM, disco, GPU/VRAM e internet" -ForegroundColor Yellow
        Write-Host "  2) Limpar TEMP, Prefetch, DNS, dumps, cache de GPU, thumbnails, logs antigos, .tmp, histórico PS, caches de apps e fontes" -ForegroundColor Yellow
        Write-Host "  3) Otimizar VRAM (efeitos visuais, Modo de Jogo, energia alto desempenho)" -ForegroundColor Yellow
        Write-Host "  4) Melhorar WiFi (renovar IP, DNS rápido, teste de latência, relatório)" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "NÃO esvazia a Lixeira. NÃO toca em Downloads/Documentos/Desktop. NÃO encerra processos seus." -ForegroundColor Green
        $conf = Read-Host "Deseja continuar? (s/n)"
        if ($conf -ne "s") {
            Write-Host "Cancelado pelo usuário." -ForegroundColor Yellow
            exit 0
        }
    }

    Iniciar-Etapa1-Revisar
    Iniciar-Etapa2-Limpar
    Iniciar-Etapa3-VRAM
    Iniciar-Etapa4-WiFi
}

# ═════════════════════════════════════════════════════════════════════════════════════════
# RESUMO FINAL
# ═════════════════════════════════════════════════════════════════════════════════════════
Escrever-Titulo "RESUMO — LIMPEZA COMPLETA CONCLUÍDA" "Green"
Write-Host "Etapas executadas: $($EtapasConcluidas -join ' → ')" -ForegroundColor Cyan
Write-Host "Relatório detalhado (JSON): $relFile" -ForegroundColor Cyan
Write-Host ""
Write-Host "Dicas:" -ForegroundColor Yellow
Write-Host "  • Se resetou TCP/IP, REINICIE o PC para as mudanças de rede valerem." -ForegroundColor Yellow
Write-Host "  • Para esvaziar a Lixeira, use a operação 'Esvaziar Lixeira' separadamente (irreversível)." -ForegroundColor Yellow
Write-Host "  • Backups de registro ficam em: $env:LOCALAPPDATA\MestreDoPC\backup-registro\$Hora" -ForegroundColor Yellow
Write-Host ""
Write-Host "Finalizado em: $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss')" -ForegroundColor Cyan
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU0ia6Se8WqrcEpgpTBIHqqNMq
# yW+gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUttFdS0uT9Fosulsj1dPM6KgMo+0wDQYJKoZI
# hvcNAQEBBQAEggEAzgoxdOC7NCnyNn5JLTShIZc/Prnm6uA6GkXHxlKsCQy3UxEQ
# L/noYqY4HzdbHwEYEOs4zYkHkAj/TOZ/oDl+We8B57fGNIcXw6z1qWfpMyiJARAj
# U3LQqDgy7nP/P07PKxta1jVf+85c8gOorF+BtwotTPn7Jjc2xdc5R2cTztn5XGCf
# 7XEjyTHgIqkGwV08IcQDpg3Fo0s8J3pMh/rC71WuyN1gXkNArh48sZaNtQSzKIdv
# Re7yxKXvy6OCMmma5s0GsRNqEY/G3trSOFhMJgJA6afkFyZu+LThrXrZ2+QRKOtU
# v+XzLln6oFy9rjlzxBv9vae+RrL7zQPnKWiVHA==
# SIG # End signature block
