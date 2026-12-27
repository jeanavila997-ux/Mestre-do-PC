# OpenCode × Mestre do PC

Integração completa entre o [OpenCode](https://opencode.ai) (V2) e o Mestre do PC: MCP, skills, comandos, agente especializado, CLI e endpoint HTTP de status.

## O que fica disponível

| Camada | Arquivo / rota | Função |
|---|---|---|
| MCP | `mcp-server/index.js` registrado em `~/.config/opencode/opencode.json` | Expõe as operações da whitelist e as tools extras (`run_operation`, `classificar_comando`, `consultar_status_launcher`, `mestre_diagnosticar_saude_sistema`, `search_obsidian`…) |
| Config do projeto | `.opencode/opencode.json` | Carrega `docs/OPENCODE.md` como instrução e `./skills-globais` como fonte de skills |
| Skill | `.opencode/skills/mestre-do-pc/SKILL.md` | Ensina o agente a usar as tools do Mestre com segurança |
| Comandos | `.opencode/commands/mestre-status.md`, `mestre-diagnostico.md`, `mestre-memoria.md` | Atalhos `/mestre-status`, `/mestre-diagnostico` e `/mestre-memoria` no OpenCode |
| Agente | `.opencode/agents/mestre-pc.md` | Subagente somente leitura para diagnóstico do Windows |
| Skills globais | `skills-globais/` → `~/.config/opencode/skills/` | Sincronizadas pelo script PowerShell ou pela CLI |
| CLI | `node scripts/mestre-cli.js opencode status` / `sync` | Inspeciona e configura a integração (com `--json`) |
| API | `GET http://127.0.0.1:7777/opencode/status` | Estado da integração em JSON (mesma autorização do `/run`) |

## Instalação rápida

1. Com o launcher ativo em `http://127.0.0.1:7777`, rode na raiz do repositório:

   ```powershell
   node scripts/mestre-cli.js opencode sync
   ```

   O comando:
   - grava `mcp.servers.mestre-do-pc` no `~/.config/opencode/opencode.json` (faz backup `.bak-mcp-installer-*` e preserva o restante);
   - copia as `SKILL.md` de `skills-globais/` para `~/.config/opencode/skills/`.

2. Confira o estado:

   ```powershell
   node scripts/mestre-cli.js opencode status
   opencode mcp list
   ```

   `opencode mcp list` deve mostrar `mestre-do-pc connected`. O OpenCode recarrega config, skills, comandos e agentes sozinho; não precisa reiniciar.

3. Alternativa pelos scripts PowerShell para os demais clientes (Claude Code, Claude Desktop, Cline, Codex, Grok):

   ```powershell
   pwsh ./scripts/instalar-mcp-clientes.ps1 -Client OpenCode
   pwsh ./skills-globais/sincronizar-para-agentes.ps1 -Destinos opencode
   ```

## CLI

```powershell
node scripts/mestre-cli.js opencode status          # resumo legível
node scripts/mestre-cli.js opencode status --json   # contrato para automação
node scripts/mestre-cli.js opencode sync            # MCP + skills no OpenCode global
node scripts/mestre-cli.js opencode sync --json
```

`status` verifica: launcher (`/ping`), versão do OpenCode CLI, MCP `mestre-do-pc`, config do projeto, comandos/agentes e contagem de skills.

## API local

### `GET /opencode/status`

Mesma autorização das rotas administrativas (`X-Mestre-Client` + token/sessão quando exigido). Retorna:

```json
{
  "ok": true,
  "mcp": { "name": "mestre-do-pc", "configured": true, "transport": "local" },
  "globalConfig": { "file": "C:\\Users\\<voce>\\.config\\opencode\\opencode.json", "exists": true, "validJson": true },
  "projectConfig": { "exists": true, "instructions": ["docs/OPENCODE.md"], "skillSources": ["./skills-globais"] },
  "files": { "commands": ["mestre-diagnostico", "mestre-memoria", "mestre-status"], "agents": ["mestre-pc"], "projectSkills": ["mestre-do-pc"] },
  "skills": { "project": 1, "globaisSource": 13, "globalSynced": 13 },
  "launcher": { "version": "11.2.3", "alive": true }
}
```

A rota é somente leitura e nunca devolve tokens. O MCP continua sendo a porta de execução: o OpenCode fala `stdio` com `mcp-server/index.js`, que chama o launcher com `X-Mestre-Client: mcp` e o token local.

## Segurança

- Nenhuma tool nova de execução foi criada: o agente só usa as operações da whitelist (`v10/allowed-operations.json`) e as tools extras já existentes.
- O token `MESTRE_LOCAL_MCP_TOKEN` fica só no `.env.local`; o instalador não grava segredo no `opencode.json`.
- Operações destrutivas continuam exigindo confirmação explícita; a skill e o agente reforçam isso no prompt.
- `.opencode/node_modules`, caches e backups `*.bak-*` são ignorados pelo git.

## Solução de problemas

| Sintoma | O que fazer |
|---|---|
| `mestre-do-pc` não aparece no OpenCode | `opencode mcp list`; se ausente, `node scripts/mestre-cli.js opencode sync` e rode de novo. |
| MCP aparece desconectado | Confirme `http://127.0.0.1:7777/ping` e que o Node do `command` é `>=22.13.0`. |
| Tools do Mestre sem permissão | O launcher precisa do `.env.local` com `MESTRE_LOCAL_MCP_TOKEN` e estar rodando. |
| Skill não carrega | Confira o ID pelo caminho (`mestre-do-pc`, `turbo-pc`…) e o frontmatter `description`. |
| Comando `/mestre-status` falha | Rode `node scripts/mestre-cli.js opencode status` no terminal para ver o erro real. |
