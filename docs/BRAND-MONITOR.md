# Monitor de marca

Varredura diária de superfície de marca para o Mestre do PC. Coleta índice do
Google, notícias, Certificate Transparency, DNS, TLS e headers HTTP; compara com
o snapshot anterior e grava um relatório com alertas e achados.

Config padrão: `config/brand-monitor.json` (marca `vitrinedeapps`).
Estado: `v10/data/brand-monitor/` (ignorado pelo Git).
Log da tarefa: `logs/brand-monitor.log`.

## O que coleta

| Fonte | Dados |
|---|---|
| SerpApi Google | `site:` do domínio, menções externas e busca pela marca |
| SerpApi News | notícias recentes com a marca |
| Cert Spotter | certificados emitidos e nomes (SAN) do domínio primário |
| Google DNS (DoH) | A, AAAA, NS, MX, CAA, DS, SPF e DMARC |
| TLS | emissor, validade, SAN e protocolo de apex e `www` |
| HTTP | status, título, `Server`, `X-Powered-By` e headers de segurança |
| Variantes | registro/NXDOMAIN de `.com`, `.net`, `.app`, `.store`, `.site`, `.online`, `.shop`, `.com.br` |

Nada é autenticado ou explorado: não há login, envio de payload, upload de arquivo
nem validação de credencial. HTTP/TLS só nos domínios primários; variantes apenas DNS.

## Configuração

```json
{
  "brand": "vitrinedeapps",
  "primaryDomains": ["vitrinedeapps.cloud"],
  "ownedDomains": ["vitrinedeapps.cloud", "vitrinedeapps.store", "vitrinedeapps.com.br"],
  "variantDomains": ["vitrinedeapps.com", "..."],
  "serpQueries": ["site:vitrinedeapps.cloud", "\"vitrinedeapps\""],
  "newsQueries": ["\"vitrinedeapps\""],
  "maxResultsPerQuery": 10,
  "timeoutMs": 20000,
  "keepSnapshots": 30
}
```

- `ownedDomains`: variantes declaradas como suas. Variante registrada fora dessa
  lista gera achado `warn` para confirmar titularidade.
- `serpQueries` / `newsQueries`: cada item consome 1 busca da SerpApi.
- `keepSnapshots`: quantos snapshots JSON manter (os mais antigos são apagados).

## Uso manual

```powershell
npm run brand:monitor -- run
npm run brand:monitor -- status
npm run brand:monitor -- run --offline   # sem SerpApi; DNS/TLS/CT/HTTP continuam
npm run brand:monitor -- run --json      # snapshot completo
```

Saídas:

- `v10/data/brand-monitor/latest.md` — relatório legível.
- `v10/data/brand-monitor/state.json` — último score/alertas.
- `v10/data/brand-monitor/snapshots/*.json` — histórico.

## Agendamento diário

```powershell
pwsh scripts/registrar-brand-monitor.ps1              # todos os dias às 09:00
pwsh scripts/registrar-brand-monitor.ps1 -Horario 07:30
pwsh scripts/registrar-brand-monitor.ps1 -Remover
Start-ScheduledTask -TaskName MestreDoPC_BrandMonitor # rodar agora
```

A tarefa `MestreDoPC_BrandMonitor` roda como SYSTEM com privilégio máximo e chama
`scripts/brand-monitor.ps1`, que executa o Node e grava uma linha por execução em
`logs/brand-monitor.log`.

## Tools MCP

| Tool | Cota | O que faz |
|---|---|---|
| `brand_monitor_run` | 4 buscas | Executa a varredura e atualiza o relatório |
| `brand_monitor_status` | 0 | Score, alertas e caminho do último snapshot |
| `brand_monitor_report` | 0 | Relatório Markdown completo |

Reinicie o launcher após editar o catálogo:
`pwsh scripts/restart-launcher.ps1`.

## Como ler o resultado

- **Alertas**: mudanças em relação ao snapshot anterior (novo resultado indexado,
  novo certificado/SAN, variante que passou de livre para registrada, mudança de
  DNS/TLS/HTTP, queda de score).
- **Achados permanentes**: problemas estruturais atuais (DMARC `none`, sem CAA,
  sem DNSSEC, headers ausentes, domínio sem conteúdo/indexação, variante registrada
  fora de `ownedDomains`).
- **Score 0–100**: headers, DMARC, CAA, DNSSEC e exposição de `X-Powered-By`.
  Não mede risco de malware; mede postura e superfície.

Primeira execução é **baseline**: não gera alertas, só achados. As seguintes
comparam com o snapshot anterior.

## Custos e limites

- Cada execução completa consome **4 buscas** da SerpApi (3 Google + 1 News);
  diário ≈ 120 buscas/mês, abaixo do free (250). `--offline` e `status` não consomem.
- Cert Spotter é consultado sem chave; pode responder `429` — o erro fica no snapshot.
- DNS usa `dns.google` (DoH). A disponibilidade do monitor depende desse endpoint.
- A tarefa como SYSTEM precisa de `node` no PATH de máquina (`C:\Program Files\nodejs`);
  o wrapper tem fallback para esse caminho.

## Troubleshooting

| Sintoma | Causa provável |
|---|---|
| `SERPAPI_KEY ausente` | chave não está em `.env.local` |
| `SerpApi HTTP 429` | cota/limite por hora; rode `--offline` ou aguarde |
| Tarefa não roda | `schtasks /Query /TN MestreDoPC_BrandMonitor`; veja `logs/brand-monitor.log` |
| Score muito baixo | headers/DMARC/CAA/DNSSEC ausentes — ver tabela de postura |
| A mudando todo dia | rotação normal do CDN Hostinger; alerta é `info` |
