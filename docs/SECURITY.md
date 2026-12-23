# Política de Segurança

Não abra vulnerabilidades publicamente. Use o recurso **Report a vulnerability** do GitHub quando disponível.

## Regras do projeto

- A interface não deve enviar comandos PowerShell livres ao launcher.
- O launcher V10 aceita apenas comandos presentes em `v10/allowed-operations.json`.
- Comandos produzidos por Ollama, Claude ou outros modelos não são autorizados automaticamente.
- Operações administrativas devem ser revisadas e testadas antes de entrar no catálogo.
- Nunca publique tokens, credenciais, certificados, bancos de licença ou chaves privadas.
- Só o dono altera o catálogo: criar, editar, ativar ou excluir comandos exige o painel local e o login de administrador.
- O Desktop Commander lê, grava e executa em todo o PC: pelo painel exige o login; pela IA, uma aprovação de uso único presa à ferramenta e aos argumentos.
- Operação destrutiva pedida por IA exige aprovação, tanto no `/run` quanto no `/mcp`.
- O Modo Livre começa desligado a cada início e sempre expira.

## MOD-VT — VirusTotal

- A consulta é **hash-first por padrão**: só o SHA-256 sai da máquina. O upload de arquivo (`vt scan file`) publica o arquivo no corpus público do VirusTotal de forma **irreversível** — a operação `vt_file_scan` fica **desativada** no catálogo.
- A credencial `VTCLI_APIKEY` vive apenas em `.env.local`. **Nunca** passar via `--apikey` em argumentos (vaza em `logs/audit/`, no `psQueue` e na lista de processos).
- O `vt_file_scan` exige confirmação dupla **e** ativação manual em `/gerenciar-comandos.html`, com autorização explícita do titular dos dados.
- O cache (`v10/data/vt-cache/`) e a cota (4 req/min, 500/dia) existem para evitar estouro de quota. Detalhes em `docs/VT-CLI.md`.
- Wi-Fi: `wifi_netsh_key_clear` mascara a senha na saída do launcher (o Mestre nunca exibe nem registra a senha real). Para ver a senha, o usuário roda o `netsh` manualmente no próprio terminal.

## Aviso

Este software executa operações de manutenção do Windows. Faça backup e revise ações classificadas como destrutivas antes do uso em produção.

## Dependências — estado do audit

`npm audit` **zerado em todos os projetos**: raiz, `mcp-server/`, `v10/`,
`browser-extension/` e a skill `analise-wifi-lan/web`.

### Overrides de segurança (padrão do `mcp-server/package.json`)

| Pacote | Versão | Alerta |
| :--- | :--- | :--- |
| `cross-spawn` | `7.1.1` | **Command injection no Windows** (crítica) — o launcher spawna processos |
| `tar` | `8.0.2` | Symlink containment bypass (API `x`/`c` testada em round-trip) |
| `ws` | `8.23.1` | Memory-exhaustion DoS (puppeteer/mqtt) |
| `node-forge` | `1.4.4` | ASN.1 OID truncation |
| `archiver` | `8.0.0` | Cadeia do `exceljs` no `desktop-commander` |
| `glob` | `14.0.7` | AbortSignal bypass / DoS por globparts |
| `readdir-glob` | `4.0.0` | Cadeia do `archiver` |
| `uuid` | `11.1.1` | Bounds check ausente em v3/v5/v6 |
| `zod` | `4.6.7` | DoS na validação de coleções oversized |

O `@wonderwhy-er/desktop-commander` foi atualizado para `0.3.5`, que passou a
aceitar `zod@4` — por isso o override de `zod` funciona sem quebrar a API.
**Não há mais risco aceito em aberto nesta categoria.**

### Regra

Ao adicionar/atualizar dependência: rode `npm audit` em raiz, `mcp-server/`,
`v10/`, `browser-extension/` e `skills-globais/03-rede/analise-wifi-lan/web`.
Se um alerta só tiver correção com breaking change, registre aqui **com o motivo**
e o caminho de execução (local/remoto) antes de aceitar.

