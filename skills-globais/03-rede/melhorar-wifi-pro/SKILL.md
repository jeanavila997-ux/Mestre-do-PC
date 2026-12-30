---
name: melhorar-wifi-pro
description: Diagnostica e otimiza o Wi-Fi local (canal, largura, driver, latencia ao gateway e seguranca WPA/PMF) com script somente leitura que gera JSON, dashboard HTML e relatorio MD. Use para Wi-Fi lento/instavel, latencia em jogos, escolha de canal 5 GHz e auditoria de seguranca da rede sem fio.
---

# Skill: Melhorar Wi-Fi PRO — Mestre do PC

**Objetivo:** diagnostico preciso da rede sem fio com recomendacoes acionaveis de desempenho e seguranca. Sucessora da `melhorar-wifi-local` (v1), reescrita para corrigir falsos negativos e erros de JSON.

## Quando usar

- Wi-Fi lento ou instavel mesmo com bom sinal
- Latencia alta em jogos/videochamadas (mede o gateway, nao so a internet)
- Escolha de canal 5 GHz e avaliacao de 80 vs 160 MHz
- Auditoria de seguranca: WPA legado, TKIP, WEP/aberta, PMF (802.11w), WPS

## O que faz (v2.0.0)

1. **Interface** — SSID, banda, canal, sinal %, RSSI estimado (rotulado como estimativa), taxas Rx/Tx, autenticacao e cifra. Parsing bilingue (pt-BR/en-US).
2. **Vizinhanca** — ocupacao real por canal (contagem de BSSIDs). **Privacidade:** nao grava SSIDs de redes vizinhas.
3. **Canal** — sugere canal 5 GHz nao-DFS com menor ocupacao, so quando ha ganho real.
4. **Largura** — fisica correta: 160 MHz apenas nos centros 50 (36-64) e 114 (100-128, DFS); canais 149-165 limitam a 80 MHz.
5. **Driver** — `Get-NetAdapter` (versao + data) com fallback `netsh wlan show drivers` bilingue.
6. **Latencia** — 4 pings ICMP ao gateway padrao (media, maximo, perda) via .NET Ping.
7. **Seguranca** — alertas para rede aberta/WEP, WPA v1, TKIP; sugere WPA3, PMF e desativacao de WPS. **Nunca le senhas de perfil** (sem `key=clear`).
8. **Saidas** — `dados-wifi-pro.json`, `relatorio-wifi-pro.md` e, com `-GenerateDashboard`, `melhorar-wifi-pro-dashboard.html` (todo valor externo escapado contra XSS).

## Garantias

- **100% leitura**: nenhum `netsh ... set`, nenhuma alteracao de DNS, firewall, registro ou roteador.
- **Sem erros de escopo/JSON**: arrays sempre serializados como arrays; variaveis so via objeto de resultado.
- Exit code 0 em sucesso; 1 se nao houver interface Wi-Fi conectada.

## Como executar

```powershell
cd $env:MESTRE_PROJETO_PATH\skills-globais\03-rede\melhorar-wifi-pro

# Diagnostico (JSON + MD)
pwsh -NoProfile -File .\melhorar-wifi-pro.ps1

# Completo (JSON + MD + dashboard HTML)
pwsh -NoProfile -File .\melhorar-wifi-pro.ps1 -GenerateDashboard

# Opções
pwsh -NoProfile -File .\melhorar-wifi-pro.ps1 -GenerateDashboard -SkipPing -SkipDriverCheck -OutJson .\minha-analise.json
```

| Parametro | Padrao | Descricao |
|---|---|---|
| `-Interface` | `Wi-Fi` | Nome da interface (fallback automatico para a 1a conectada) |
| `-OutJson` | `.\dados-wifi-pro.json` | Caminho do JSON |
| `-GenerateDashboard` | off | Gera o dashboard HTML |
| `-SkipDriverCheck` | off | Pula coleta de driver |
| `-SkipPing` | off | Pula latencia ao gateway |

## Pos-execucao

1. Leia `relatorio-wifi-pro.md` (recomendacoes por prioridade).
2. Aplique canal/largura/seguranca **manualmente no roteador**.
3. Recolete e compare antes/depois (taxas, latencia, perda).
4. **Privacidade:** SSID/BSSID revelam localizacao em bases publicas (ex.: Wigle) — anonize antes de compartilhar o relatorio.
