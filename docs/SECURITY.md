# Política de Segurança

Não abra vulnerabilidades publicamente. Use o recurso **Report a vulnerability** do GitHub quando disponível.

## Regras do projeto

- A interface não deve enviar comandos PowerShell livres ao launcher.
- O launcher V10 aceita apenas comandos presentes em `v10/allowed-operations.json`.
- Comandos produzidos por Ollama, Claude ou outros modelos não são autorizados automaticamente.
- Operações administrativas devem ser revisadas e testadas antes de entrar no catálogo.
- Nunca publique tokens, credenciais, certificados, bancos de licença ou chaves privadas.

## MOD-VT — VirusTotal

- A consulta é **hash-first por padrão**: só o SHA-256 sai da máquina. O upload de arquivo (`vt scan file`) publica o arquivo no corpus público do VirusTotal de forma **irreversível** — a operação `vt_file_scan` fica **desativada** no catálogo.
- A credencial `VTCLI_APIKEY` vive apenas em `.env.local`. **Nunca** passar via `--apikey` em argumentos (vaza em `logs/audit/`, no `psQueue` e na lista de processos).
- O `vt_file_scan` exige confirmação dupla **e** ativação manual em `/gerenciar-comandos.html`, com autorização explícita do titular dos dados.
- O cache (`v10/data/vt-cache/`) e a cota (4 req/min, 500/dia) existem para evitar estouro de quota. Detalhes em `docs/VT-CLI.md`.
- Wi-Fi: `wifi_netsh_key_clear` mascara a senha na saída do launcher (o Mestre nunca exibe nem registra a senha real). Para ver a senha, o usuário roda o `netsh` manualmente no próprio terminal.

## Aviso

Este software executa operações de manutenção do Windows. Faça backup e revise ações classificadas como destrutivas antes do uso em produção.

## Dependências — estado do audit

`npm audit` zerado na raiz, em `mcp-server/`, `browser-extension/` e na skill `analise-wifi-lan/web`. Overrides de segurança aplicados (padrão já usado em `mcp-server/package.json`):

- `cross-spawn@7.1.1` — corrige **command injection no Windows** (crítica, GHSA-ghv9-86vm-4v8m). Relevante porque o launcher spawna processos.
- `ws@8.23.1` — memory-exhaustion DoS (puppeteer/mqtt).
- `tar@8.0.2` — symlink containment bypass; API `x`/`c` testada (round-trip OK), usada pelo `@qwen-code/cua-sdk`.
- `node-forge@1.4.4` (sob `desktop-commander`) — ASN.1 OID truncation.

### Risco aceito (documentado, não corrigido)

- **`zod@3` via `@wonderwhy-er/desktop-commander`** (GHSA-mrhx-c7xc-m3w5, DoS por validação de coleções oversized). O pacote declara `zod@^3.24.1`; forçar `zod@4` quebra a API (`.email()`, error maps). O vetor é validação de entrada do LLM/rede — mitigado por rodar local e pelo rate limiting do MCP. Reavaliar quando o `desktop-commander` publicar versão com `zod@4`.
- **8 moderadas no `v10`** (glob/minimatch/archiver/uuid via `exceljs`): DoS/traversal em ferramentas de relatório, sem caminho de execução remota no launcher. Bumps são major com risco de quebra; monitorar releases do `desktop-commander`.
