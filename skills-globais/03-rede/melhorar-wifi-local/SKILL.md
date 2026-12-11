# Skill: Melhorar Wi-Fi Local — Mestre do PC

**Objetivo:** Coletar dados atuais da rede sem fio e aplicar melhorias de performance, estabilidade e throughput para adaptadores Wi-Fi 6 (802.11ax) e roteadores compatíveis.

## Quando usar

- Conexão Wi-Fi lenta ou instável mesmo com boa sinalização
- Transferências de arquivo lentas entre dispositivos da LAN
- Latência alta em jogos ou videochamadas sobre Wi-Fi
- Desejo de otimizar o canal e a largura de banda 5 GHz/6 GHz

## O que faz

1. **Diagnóstico rápido** — consulta interface, banda, canal, sinal, taxa de transferência e configurações de segurança.
2. **Otimização de canal** — sugere o melhor canal 5 GHz livre na vizinhança, evitando DFS e sobreposição.
3. **Atualização de driver** — verifica versão do driver e sugere update se necessário.
4. **Configurações de rádio** — potencia de transmissão, width (80/160 MHz) e modo de operação.
5. **Relatório HTML** — gera dashboard similar ao `dashboard-rede.html` da pasta `analise-wifi-lan`.

## Entrada esperada

O script aceita parâmetros opcionais via variáveis de ambiente ou linha de comando:

| Variável | Padrão | Descrição |
|---|---|---|
| `WIFI_INTERFACE` | `Wi-Fi` | Nome da interface sem fio (ex: `Wi-Fi`, `Wi‑Fi`) |
| `WIFI_OUTPUT` | `.\\dados-wifi-melhoria.json` | Caminho do JSON de saída |
| `GENERATE_DASHBOARD` | `1` | Se `1`, gera dashboard HTML embutindo os dados |
| `SKIP_SPEEDTEST` | `0` | Pular teste de velocidade Cloudflare |

## Arquivos gerados

| Arquivo | Descrição |
|---|---|
| `dados-wifi-melhoria.json` | Dados coletados e análise de melhoria |
| `melhorar-wifi-dashboard.html` | Dashboard visual (se `GENERATE_DASHBOARD=1`) |
| `relatorio-wifi.md` | Relatório markdown com melhorias sugeridas |

## Como executar

```powershell
# Na pasta da skill
cd $env:MESTRE_PROJETO_PATH\skills-globais\03-rede\melhorar-wifi-local

# Análise básica (gera JSON)
pwsh -NoProfile -File .\melhorar-wifi.ps1

# Com dashboard HTML
pwsh -NoProfile -File .\melhorar-wifi.ps1 -GenerateDashboard

# Interface personalizada
pwsh -NoProfile -File .\melhorar-wifi.ps1 -WIFI_INTERFACE "Wi-Fi" -WIFI_OUTPUT .\\minha-analise.json
```

## Próximos passos após execução

1. Revise `dados-wifi-melhoria.json` para ver métricas atuais
2. Consulte `relatorio-wifi.md` para recomendações específicas
3. Aplique as alterações no painel do roteador (canal, largura, modo)
4. Atualize o driver da placa de rede se houver versão mais recente
5. Recolete dados após mudanças para comparar antes/depois