# MOD-VT — VirusTotal (vt-cli)

Módulo de *threat intel* do Mestre do PC. **Hash-first por padrão**: calcula SHA-256 local e consulta o VirusTotal **apenas pelo hash**. O arquivo nunca é transmitido.

## Camadas

| Camada | O que faz | Envia dados? |
|---|---|---|
| **1 — hash-first (padrão)** | SHA-256 local + `vt file <hash>` | só o hash |
| **2 — upload (opt-in, desativado)** | `vt scan file <path>` | o arquivo inteiro, **público e permanente** |

A camada 2 (`vt_file_scan`) está **desativada no catálogo** (`enabled: false`). Não há "desfazer" um upload: o arquivo entra no corpus público do VirusTotal (Google). Para ativá-la, o titular dos dados precisa autorizar explicitamente; use `/gerenciar-comandos.html`.

## Instalação (pré-requisito)

O binário `vt` é instalado via winget, com **versão pinada**:

```powershell
pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -Sha256Confirmado
```

| Campo | Valor |
|---|---|
| Package ID | `VirusTotal.vt-cli` |
| Versão pinada | **1.3.1** |
| Publisher | VirusTotal |
| Licença | Apache-2.0 |
| Moniker (PATH) | `vt` |
| Tipo | ZIP portable, x64 |
| SHA256 (v1.3.1) | `0B355668ACBD181B2B8D9A04BCF70853616FB7A96F41491243B8DAAA077DA947` |

### Verificação do artefato e do binário

```powershell
# 1) baixa o pacote e compara o SHA256 do ZIP (não instala nada)
pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -VerificarArtefato

# 2) instala a versão pinada
pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -Sha256Confirmado

# 3) confere o SHA256 do executável instalado
pwsh -NoProfile -File .\scripts\install-prereqs.ps1 -Pacote vt-cli -VerificarBinario
```

| Artefato | SHA256 |
| :--- | :--- |
| `Windows64.zip` (v1.3.1) | `0B355668ACBD181B2B8D9A04BCF70853616FB7A96F41491243B8DAAA077DA947` |
| `vt.exe` extraído do ZIP (16.380.928 bytes) | `1F46C735B74A0A094B10FAA3C58FEE84577E767E2C7DF3C2B0799EC8FF85C404` |

**Proveniência do pin do binário:** o ZIP foi baixado do release oficial
(`github.com/VirusTotal/vt-cli/releases/download/1.3.1/Windows64.zip`), conferido
com o SHA256 acima e então extraído; o hash do `vt.exe` foi calculado do arquivo
extraído. Se `-VerificarBinario` divergir, **não use o binário** até investigar —
pode ser atualização parcial, corrupção ou substituição.

### ⚠️ Supply chain

O README oficial do vt-cli avisa: *"For Windows users, there's a Winget manifest available. Please note this is not maintained by VirusTotal."* O binário é oficial, **o manifesto winget é da comunidade**. Por isso a versão é pinada e o SHA256 é registrado aqui — mesmo princípio de lockfile. Atualizar a versão exige atualizar este documento e `scripts/install-prereqs.ps1`.

## Credencial

Precedência do vt-cli: `--apikey` > `VTCLI_APIKEY` > `~/.vt.toml` (`vt init`).

- **Use `VTCLI_APIKEY` em `.env.local`** (isolado por projeto, não escreve no home).
- **Nunca `--apikey` em argumentos** — vaza em `logs/audit/`, no `psQueue` e na lista de processos.
- Alternativa: `vt init` grava no home do usuário.

## Cota e cache

Plano gratuito: **4 req/min, 500/dia**. O módulo aplica:

- **Cache em disco** com TTL 24 h em `v10/data/vt-cache/<sha256>.json` — consulta repetida não queima requisição;
- **Rate limiter serial** (15 s entre chamadas de rede) no `vt_hash_checkup`;
- **Ledger de cota diária** (`v10/data/vt-quota.json`): conta cada tentativa de chamada e
  bloqueia antes de tocar na rede quando os 500/dia acabam. Reseta à meia-noite UTC.
  O consumo aparece como `summary.quotaToday` (`used`/`remaining`/`perDay`) e também em
  `vt_health` e `vt_cache_status`;
- Veredito vira evidência datada (alimenta `search_obsidian` quando sincronizado).

## Operações no catálogo

| id | O que faz | Risco | Confirm |
|---|---|---|---|
| `vt_version` | `vt version` | 🟢 | nenhuma |
| `vt_file_lookup` | `vt file <hash> --format json` | 🟢 | nenhuma |
| `vt_url_lookup` | `vt url <url> --format json` | 🟠 | nenhuma |
| `vt_domain_lookup` | `vt domain <d> --format json` | 🟠 | nenhuma |
| `vt_ip_lookup` | `vt ip <ip> --format json` | 🟠 | nenhuma |
| `vt_url_scan` | `vt scan url <url> --wait` | 🟠 | simples |
| `vt_file_scan` | `vt scan file <path> --wait` | 🔴 | dupla (**desativada**) |

URL/domínio/IP são 🟠 porque a consulta **revela à VirusTotal (Google) qual infraestrutura você está investigando**. Em consultoria com NDA isso importa. Hash revela pouco, por isso é 🟢.

## Tools MCP

| Tool | Função |
|---|---|
| `vt_health` | versão + se a key está configurada + cota |
| `vt_hash_checkup` | `[paths]` → SHA-256 local → `vt file` (com cache + rate limit) → verdict |
| `vt_cache_status` | entradas do cache (válidas/expiradas/corrompidas) + economia de cota |
| `vt_scan_upload` | camada 2 gated: dry-run por padrão, upload só com dupla confirmação |
| `vt_evidence` | converte o relatório em nota Markdown de evidência (puro) |
| `vt_evidence_write` | grava a evidência em `Mestre/Evidencias-VT/` no vault Obsidian |

## Evidências no Obsidian

Todo checkup pode virar evidência datada e pesquisável:

```text
vt_hash_checkup → vt_evidence_write → sync_obsidian → search_obsidian
```

A nota inclui frontmatter (`tipo: evidencia-threat-intel`, `fonte: VirusTotal (hash-first)`),
tabela por arquivo (SHA-256 truncado, veredito, engines) e a seção de falhas. O caminho
de gravação é fixo (`Mestre/Evidencias-VT`) e só é aceito dentro da pasta do usuário —
pastas protegidas (`cofre`, `.ssh`, `.mcp-auth`, `.obsidian`) são recusadas.

## Não adicionar

| Item | Motivo |
|---|---|
| `vt.download` | grava malware em disco; exige premium; antivírus local conflita |
| `vt.hunting.ruleset.*` | altera estado remoto LiveHunt da conta |
| `vt.search` / `vt.retrohunt` | premium (Intelligence); 403 previsível no plano gratuito |
