---
name: limpeza-completa-mestre
description: Rotina completa de 4 etapas (revisar → limpar lixos → melhorar VRAM → melhorar WiFi) do Mestre do PC. Diagnóstico de RAM/disco/GPU/internet, limpeza de TEMP/Prefetch/DNS/dumps/caches, otimização de VRAM (efeitos visuais, Modo de Jogo, energia alto desempenho) e configurações de WiFi (DNS rápido, renovar IP, latência, relatório). Nunca esvazia a Lixeira, não toca em Downloads/Documentos/Desktop, não encerra processos do usuário.
---

# Limpeza Completa do Mestre do PC

Operação `limpeza_completa_mestre` (`scripts\limpeza-completa-mestre.ps1`).

## Para que serve

É uma rotina de manutenção completa do Windows, dividida em 4 etapas:

| Etapa | O que faz | Comandos/operações usadas |
|-------|-----------|---------------------------|
| **1 — Revisar** | Diagnóstico só-leitura de RAM, disco C:, GPU/VRAM, internet, top 10 processos por RAM e uptime. Salva relatório em `%TEMP%\mestre-diagnostico-YYYYMMDD-HHMMSS.txt`. | `relatorio_rapido_do_pc`, `verificar_espaco_em_disco`, `info_gpu`, `ver_uso_ram`, `status_conexao_internet` |
| **2 — Limpar lixos** | Apaga TEMP do usuário + C:\Windows\Temp, Prefetch, cache DNS, crash dumps/minidumps, cache de GPU (NVIDIA DXCache / AMD DxCache), thumbnails, logs do Windows >30 dias, arquivos .tmp soltos em C:\, histórico do PowerShell, caches de Chrome/Edge/Discord/Teams/Spotify/Microsoft Store e cache de fontes. | `limpeza_profunda_tudo`, `limpar_cache_dns`, `limpar_minidump_crash_logs`, `limpar_cache_de_sombras_gpu`, `limpar_thumbnail_cache`, `limpar_arquivos_de_log_do_windows`, `remover_arquivos_tmp_do_sistema`, `limpar_historico_do_powershell`, `limpar_cache_de_fontes`, caches de apps |
| **3 — Melhorar VRAM** | Efeitos visuais do Windows em "desempenho" (`VisualFXSetting=2`), Modo de Jogo ligado (`AutoGameModeEnabled=1`), plano de energia Alto Desempenho, limpeza de cache de shaders da GPU. Faz backup do registro antes. | `desativar_efeitos_visuais_performance`, `ativar_modo_jogo_game_mode`, `plano_de_energia_alto_desempenho`, `limpar_cache_de_sombras_gpu` |
| **4 — Melhorar WiFi** | Limpa e renova IP/DNS (`ipconfig /flushdns`, `/release`, `/renew`), define DNS rápido (Cloudflare 1.1.1.1 ou Google 8.8.8.8 na interface ativa), testa latência (ping 1.1.1.1), gera relatório de conexões Wi-Fi (`netsh wlan show wlanreport`). Opcionalmente reseta pilha TCP/IP (requer reinício). | `limpar_cache_dns`, `dns_cloudflare_seguro_1_1_1_1`, `dns_google_8_8_8_8`, `teste_latencia_cloudflare`, `wifi_netsh_report`, `adm_local_reset_rede` (opcional) |

## Como executar

### Via UI do Mestre do PC
Abra `http://127.0.0.1:7777`, vá à categoria **Limpeza**, clique em **"Limpeza Completa Mestre do PC (diagnóstico + lixo + VRAM + WiFi)"**, confirme e acompanhe em `/run-status?id=<jobId>`.

### Via linha de comando
```powershell
# Só diagnóstico (etapa 1)
powershell -ExecutionPolicy Bypass -File scripts\limpeza-completa-mestre.ps1 -ApenasDiagnostico

# Rotina completa (4 etapas) — pede confirmação antes
powershell -ExecutionPolicy Bypass -File scripts\limpeza-completa-mestre.ps1

# Rotina completa sem pedir confirmação (útil para automação)
powershell -ExecutionPolicy Bypass -File scripts\limpeza-completa-mestre.ps1 -PularConfirmacoes

# Escolher DNS Google em vez de Cloudflare
powershell -ExecutionPolicy Bypass -File scripts\limpeza-completa-mestre.ps1 -DnsPreferido google
```

### Via MCP (se o servidor MCP estiver conectado)
Chame a tool `limpeza_completa_mestre` (classe destrutiva, requer confirmação).

## Parâmetros do script

| Parâmetro | Valor padrão | Descrição |
|-----------|-------------|-----------|
| `-ApenasDiagnostico` | `$false` | Executa apenas a etapa 1 (revisar/diagnóstico) e sai. Não altera nada. |
| `-PularConfirmacoes` | `$false` | Pula a confirmação geral antes de executar. |
| `-DnsPreferido` | `cloudflare` | `cloudflare` (1.1.1.1), `google` (8.8.8.8) ou `nenhum` (não altera DNS). |

## Regras de segurança (não-negociáveis)

1. **Nunca esvazia a Lixeira.** Se quiser esvaziar, use a operação `esvaziar_lixeira` separadamente (confirmação dupla, irreversível).
2. **Não toca em Downloads, Documentos, Desktop, modelos Ollama nem cache npm.**
3. **Não encerra processos do usuário.** Apenas lista os que mais consomem RAM.
4. **Backup do registro antes de qualquer alteração de chave** (efeitos visuais, Modo de Jogo). Os backups ficam em `%LOCALAPPDATA%\MestreDoPC\backup-registro\AAAAMMDD-HHMMSS\`.
5. Algumas etapas exigem **administrador (UAC)**. Aceite o prompt quando aparecer.
6. Se você optar por resetar a pilha TCP/IP (etapa 4), **reinicie o PC** para aplicar.

## O que NÃO faz (escopo fora)

- Não desinstala programas.
- Não atualiza drivers (use `verificar_versao_do_driver_de_video` ou `atualizar_driver_por_hardware_id` separadamente).
- Não desliga ou reinicia o PC automaticamente.
- Não mexe em arquivos pessoais (fotos, vídeos, documentos).

## Desfazer / Voltar atrás

- **Efeitos visuais:** use `restaurar_efeitos_visuais_padrao` (`VisualFXSetting=0`).
- **Modo de Jogo:** use `desativar_modo_jogo`.
- **Plano de energia:** use `plano_de_energia_equilibrado`.
- **DNS:** use `restaurar_dns_automatico_dhcp`.
- **Arquivos temporários apagados** não voltam (os aplicativos recriam conforme necessário).

## Exemplo de saída (resumo)

```
══════════════════════════════════════════════════════════════════════════════════════════
MESTRE DO PC — LIMPEZA COMPLETA v1.0
══════════════════════════════════════════════════════════════════════════════════════════
Iniciado em: 15/12/2026 14:30:00
Usuário: Jean | Computador: NOTEBOOK-JEAN

── ETAPA 1 / 4 — REVISAR: DIAGNÓSTICO COMPLETO DO PC ──
  ✅ RAM Livre: 4.20 GB de 16.00 GB (uso: 73.8%)
  ✅ Disco C: 45.12 GB livre de 476.94 GB (uso: 90.5%)
  ✅ GPU: NVIDIA GeForce RTX 3060 | VRAM: 6.0 GB | Driver: 31.0.15.2752
  ✅ Internet: OK

── ETAPA 2 / 4 — LIMPAR LIXOS ──
  ✅ 1.240 itens removidos de %TEMP% e C:\Windows\Temp.
  ✅ Prefetch limpo (184 itens).
  ✅ Cache de DNS limpo.
  ✅ Cache de GPU limpo (412 itens).
  ✅ Thumbnail cache limpo (6 arquivos).
  ...

── ETAPA 3 / 4 — MELHORAR VRAM ──
  ✅ Efeitos visuais definidos para 'Ajustar para melhor desempenho'.
  ✅ Modo de Jogo ativado.
  ✅ Plano de energia 'Alto Desempenho' ativado.

── ETAPA 4 / 4 — MELHORAR WIFI ──
  ✅ DNS limpo e IP renovado.
  ✅ DNS Cloudflare (1.1.1.1 / 1.0.0.1) definido na interface 'Wi-Fi'.
  ✅ Latência média para 1.1.1.1: 12.4 ms

══════════════════════════════════════════════════════════════════════════════════════════
RESUMO — LIMPEZA COMPLETA CONCLUÍDA
══════════════════════════════════════════════════════════════════════════════════════════
Etapas executadas: Revisar → Limpar → VRAM → WiFi
Relatório detalhado (JSON): C:\Users\Jean\AppData\Local\Temp\mestre-diagnostico-20261215-143000.txt
```

## Operações relacionadas no catálogo

- `limpeza_rapida_completa` — só TEMP usuário + Windows (rápido)
- `limpeza_profunda_tudo` — TEMP + Windows Temp + Prefetch + DNS
- `turbo_pc_otimizar` — otimização completa com backup/desfazer (mais abrangente que esta skill)
- `admin_turbo_admin` — admin: Windows\Temp >24h, DISM, cache WU, retrim SSD
- `info_gpu` / `placa_de_video_gpu` — só consultar VRAM
- `wifi_netsh_interfaces` / `wifi_netsh_networks` — só consultar Wi-Fi
