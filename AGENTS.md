# AGENTS.md — Mestre do PC V10/V11

Instrução curta para agentes. Textos visíveis ao Jean em **pt-BR**; nomes de API, env vars e arquivos ficam em inglês.

**Em conflito, vence o executável** (`package.json`, `.github/workflows/ci.yml`, `v10/launcher.js`, `v10/operation-registry.js`), não a prosa. `docs/CLAUDE.md` e `.github/copilot-instructions.md` são secundários e têm trechos stale: Node 20+ (real: `>=22.13.0`), `SECURITY.md`/`QWEN.md` na raiz, `validate-v11.ps1`, `ativar-atualizar-tudo.ps1` e `CATS` hardcoded na UI. Segurança: `docs/SECURITY.md`; VPS: `docs/VPS-DEPLOY.md` (o caminho de PC citado lá está desatualizado).

## Onde trabalhar

- Há vários clones deste repo nesta máquina. **O catálogo de tools vem do launcher em :7777, não do diretório atual** — com launcher de outro clone no ar, tools somem ou ficam desatualizadas. Confira antes de operar:

```powershell
Invoke-RestMethod http://127.0.0.1:7777/ping   # {status, state, activeJobs, version, pid}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -like '*launcher.js*' } | select ProcessId, CommandLine
```

- Remote real (`git remote -v`): `jeanavila997-ux/Mestre-do-PC`. Os campos `repository` dos `package.json` ainda dizem `Mestre-do-PC-V10` — não confie neles para git.
- `state: "busy"` / `activeJobs > 0` = job rodando; chamadas simultâneas voltam **429** "Limite de comandos simultâneos atingido." Serialize.
- Sempre `git status --short` no repo antes de mexer: há mudanças locais do usuário; não descarte nem commite por conta própria.
- O `opencode.json` do usuário registra o MCP `mestre-do-pc` apontando para **um** clone específico (command/cwd/MESTRE_PROJETO_PATH). Se tools `mestre_*` sumirem ou divergirem do diretório atual, compare esse registro + `/ping` + processo — não presuma que o clone da sessão é o registrado.

## Arquitetura

```
cliente (UI / MCP / extensão / Notepad++ / mobile)
  → HTTP :7777 com X-Mestre-Client (+ token quando exigido)
  → v10/launcher.js
  → v10/operation-registry.js ← v10/allowed-operations.json
  → powershell.exe (só whitelist) → jobId; GET /run-status?id=
```

- `mcp-server/index.js` (stdio) **nunca** roda PowerShell: só chama o launcher. Não cadastre tool nele; lista e schemas derivam do registry (`buildMcpToolRegistry`/`buildMcpToolSchemas`).
- Fonte da verdade da whitelist: `v10/allowed-operations.json` + `v10/operation-registry.js` (`resolve()` aceita `{id}`, `{id, params}` ou `{cmd}` já cadastrado).
- Limites do launcher (constantes em `v10/launcher.js`): `MAX_CONCURRENT_JOBS=3`, `JOB_TIMEOUT_MS` 15 min, `JOB_RETENTION_MS` 30 min.
- Só escuta `127.0.0.1`; `MPC_HOST` diferente aborta na subida. Use sempre `127.0.0.1`, nunca `localhost` (no Windows resolve `::1`; o Ollama só tem IPv4 e vira timeout em vez de falha rápida).
- Três pacotes npm independentes (raiz, `mcp-server/`, `v10/`), cada um com lockfile e `node_modules` próprios; os três exigem Node `>=22.13.0` e estão na mesma versão — bump sincronizado nos 3 `package.json`. O `postinstall` da raiz reinstala só `mcp-server/`; `v10/` (`npm install` lá dentro) é separado e **não** é instalado no CI. `v10/` carrega `@wonderwhy-er/desktop-commander` e `@qwen-code/cua-sdk`.
- `mcp/*.mcp.json` = configs MCP por servidor (versionadas); `.mcp.json` da raiz é template com placeholder. Não grave token real em nenhum dos dois.

## UI (`v10/index.html`) — pegadinhas que quebram a página

- SPA de arquivo único, sem bundler: edite o HTML/CSS/JS servidos, não existe build.
- Todo o JS vive em **um único escopo**. Duplicar declaração (`const favorites`, por exemplo) gera `SyntaxError` e derruba a UI inteira. Antes de salvar, cheque sintaxe com `node --check` num `.mjs` extraído (ou abra a página e olhe o console).
- Sidebar `#nav` é gerada por `renderNav()` a partir de `homeCategories`: categorias de `/operations` (agrupadas por `category`, na ordem recebida) + `UI_ONLY` hardcoded. Item de menu escrito à mão não aparece ali.
- Abas são CSS puro: bloco declara `data-aba="..."` e some por `body[data-aba-ativa=...]`; a categoria entra na aba certa via `CATEGORIAS_POR_ABA` (rótulo normalizado, sem acento). A aba `busca` mostra as categorias mesmo fora da aba ativa.
- Favoritos **já existem**: `favorites` + `localStorage.mestre_v10_favs`, `toggleFavorite()`, `renderFavorites()`, `#favBar`/`#favList`, estrela `.fav-star`. Reuse; não invente segundo sistema nem funções sem conferir se existem.
- `v10/mobile/` é PWA separado (`index.html` + `app.js` próprios): mudar o desktop não muda o celular.
- `v10/chat-integrado/chat-integrado.html` tem CSP `script-src 'self'` **sem** inline — JS novo ali é arquivo externo (por isso `chat-integrado-boot.js` existe). Em `v10/index.html` o launcher serve `'unsafe-inline'`, então inline funciona.
- Chat da UI fica em `v10/chat-integrado/`; `v10/chat/Soul.md` é a persona e o módulo em `v10/chat/` só serve `example-integration.html`.

## Comandos (pwsh, da raiz do repo)

```powershell
# launcher local
pwsh mcp-server/check-status.ps1        # raso: porta 7777 + MESTRE_PROJETO_PATH + node_modules do mcp-server (não chama /ping)
pwsh mcp-server/start-launcher.ps1      # sobe v10/launcher.js oculto, sem UAC; elevação garantida só pela tarefa MestreDoPC_Admin_Launcher
pwsh scripts/restart-launcher.ps1       # reinicia só o launcher, não mata todo Node
pwsh scripts/watchdog-launcher.ps1      # probe único (manual ou tarefa SYSTEM 5 min); reanima via tarefa agendada
# watchdog vivo é scripts\watchdog-loop.ps1: loop user-level de 60 s via VBS no Startup, log em logs\watchdog.log

# testes (pare o launcher de produção antes — a suíte sobe launchers próprios)
npm test                                # raiz: test/mestre-cli.test.js + suíte do mcp-server
npm run test:cli                        # só a CLI, sem subir a suíte MCP
cd mcp-server; npm ci; npm test         # node --test --test-concurrency=1
node --test test/whitelist-enforcement.test.js   # um arquivo, rodando de dentro de mcp-server/
node --test --test-name-pattern "sanitize"       # um teste por nome, idem
node --check ..\v10\launcher.js

# validação unificada (scripts/validate.mjs; default = full)
node scripts/validate.mjs --depth=quick        # estático: node --check + JSON + registry
node scripts/validate.mjs --depth=ci --json    # full com JSON (--depth=ci sozinho NÃO imprime JSON)
# pegadinha: `npm run validate` da raiz roda mcp-server/validate-mcp.js, coisa diferente
```
```powershell
# CLI / IA / turbo
npm run cli:status
npm run ia -- "Analise a arquitetura do Mestre do PC"
npm run turbo:diagnostico

# extensão e VPS
cd browser-extension; node build.js chrome; node build.js firefox
pwsh -NoProfile -File scripts/deploy-vps.ps1 -SkipRemote   # só empacota
pwsh -NoProfile -File scripts/deploy-vps.ps1
```

CI (`.github/workflows/ci.yml`): Windows, Node 22.x/24.x, job de 30 min, `npm ci --ignore-scripts` só na raiz e em `mcp-server/` (evita postinstall do `@qwen-code/cua-sdk` no Actions e o da raiz), `npm test -- --test-timeout=180000` no mcp-server, `node --check` numa **lista fixa** de 24 entrypoints e `node --test` em 8 arquivos (`v10/security/*`, `deploy/vps`, `mobile/gateway`, `scripts/proxy-lan-mobile`, `v10/elevacao`). `scripts/validate.mjs` tem outra lista (`ENTRY_POINTS`) — entrypoint novo só é coberto onde for adicionado.

## Testes — pegadinhas

- Runner: `node --test --test-concurrency=1`. Sem Jest.
- **Pare o launcher de produção (:7777) antes de `npm test`.**
- A suíte escreve em `logs/audit/` real; só alguns testes isolam via `MESTRE_AUDIT_LOG_DIR` (ex.: `diagnosticar-saude.test.js`).
- `desktop-commander-client.test.js`: 1º spawn frio (~22 s) estoura o timeout de conexão de 20 s; com cache ~2 s. Rode de novo antes de investigar.
- Porte de API nova: 403 sem `X-Mestre-Client`, URL GitHub inválida → 400, GET com shape estável.

## Regras duras

1. Nunca passe input do usuário direto ao PowerShell: `sanitizeToolArgument()` (`mcp-server/security.js`) aceita só `[a-zA-Z0-9_. -]`, 1–128 chars. Prompt passa por `checkPromptInjection()` antes do Ollama.
2. Operação nova = entrada em `v10/allowed-operations.json` (`id`, `title`, `category`, `destructive`, `description`, `command` ou `pattern`+`params` com regex ancorada `^...$`) + teste de contrato. **Não edite esse JSON sem o Jean confirmar.**
   ⚠️ Divergência conhecida: `vt_file_scan` (upload ao VirusTotal) está descrita como "DESATIVADA DE PROPÓSITO", mas **não tem** `"enabled": false` — e o registry trata ausência como habilitada (`tpl.enabled !== false`), então hoje ela resolve e está no registry MCP. Não ative nem desative por conta própria; escale ao Jean.
3. Não reabra `file://`, CORS `*` nem remova validação de Origin. Clientes aceitos: `mcp`, `v10-web`, `browser-extension`, `notepad-plus-plus`; origens extras: `MESTRE_EXTENSION_ORIGINS` (extensão) e `MESTRE_MOBILE_ORIGINS` (mobile) em `v10/launcher.js`. Alterar a whitelist (`/operations` com POST/PUT/DELETE) e usar `desktop__*` pelo painel exigem login de administrador; pela IA, `desktop__*` e operação destrutiva exigem aprovação de uso único, também no `/mcp`.
4. Auth: `mcp` → `X-Mestre-Mcp-Token` (obrigatório; launcher gera `MESTRE_LOCAL_MCP_TOKEN` em `.env.local` no 1º boot; legado sem token só com `MESTRE_ALLOW_LEGACY_MCP=1`); extensão → `X-Mestre-Extension-Token`; Notepad++ → `X-Mestre-Npp-Token` (`/npp` devolve 501 sem token). Login ChatGPT é chave `sk-…` validada na API da OpenAI (não OAuth), no `localStorage`.
5. Não comite segredos (`.env.local`, `.keys/`, tokens, `sk-…` — todos gitignored). Use `MESTRE_PROJETO_PATH`, nunca paths pessoais em scripts/HTML versionados.
6. Não desabilite Defender nem crie exclusões sem pedido. Desktop só recebe `.lnk`; staging VPS em `dist/vps-bundle/`.
7. `"type": "module"` só em `mcp-server/` e `v10/` (imports `node:`, sem `require`). A raiz **não** tem `type` (CommonJS implícito; use `.mjs`/`.cjs` explícito nos scripts da raiz).
8. Git: `dist/site/` entra só com `*.html` (png/ico ignorados); `dist/vps-bundle/` não entra. Lockfiles npm versionados entram; `yarn.lock`/`pnpm-lock.yaml` não. Commits pt-BR minúsculos: `feat:`, `fix:`, `docs:`, `security:`.

## Ambiente

Fonte completa: `.env.example`. Só as que mordem:

| Var | Default | Nota |
|---|---|---|
| `MESTRE_PROJETO_PATH` | dir do launcher | raiz para git/logs/export; nunca hardcode |
| `MESTRE_BASE_URL` | `http://127.0.0.1:7777` | lida pelo `mcp-server`, não pelo launcher |
| `MPC_PORT` / `MPC_HOST` | `7777` / `127.0.0.1` | HOST ≠ loopback → crash na subida |
| `MESTRE_LOCAL_MCP_TOKEN` | gerado no 1º boot | `.env.local` gitignored; libera cliente `mcp` e tools de DB |
| `MESTRE_ALLOW_LEGACY_MCP` | `0` | `1` = emergência: aceita `mcp` sem token (inseguro) |
| `MESTRE_SOUL_DIR` | — | isola writes de `/soul*` nos testes (`v10/soul-routes.js`) |
| `MESTRE_AUDIT_LOG_DIR` | `logs/audit` | suíte escreve no real salvo quando isolada |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | IPv4; com `OLLAMA_API_KEY` vira cloud |
| `OLLAMA_MODEL` | perfil ativo | launcher + MCP. `MESTRE_CLI_MODEL` é outro: só a CLI (`npm run ia`) |
| `MESTRE_MODO_LIVRE` | vazio | sem efeito: o Modo Livre começa desligado; liga pelo painel com login ou por aprovação |

- npm 11/12 bloqueia postinstall de `@wonderwhy-er/desktop-commander`, `puppeteer` e `sharp` — não quebra a suíte. Pins de transitivas ficam nos `overrides` de cada `package.json`; `npm audit fix` não as mexe — edite a versão à mão, depois `npm install` e `npm test`.

## Operações especiais

- Turbo: `turbo_pc_otimizar` (whitelist) já passa `-Confirmar`; `mestre_turbo_otimizar` do chat integrado exige `confirmar=true`. Backup com `desfazer.ps1` em `Projetos\_arquivo\turbo-AAAAMMDD`. Nunca esvazia lixeira nem apaga Downloads/Documentos/Desktop, modelos Ollama ou cache npm; pagefile automático; não reinicia o PC nem encerra processos.
- Desktop Commander: pacote pinado em `v10/node_modules`. No chat integrado, cliente próprio (`desktop-commander-client.js`) com prefixo `desktop__`. Também registrado como servidor MCP global no OpenCode (`~/.config/opencode/opencode.json` → `mcp.servers.desktop-commander`, apontando para esse mesmo `dist/index.js` local — não para `npx @latest`); nesse caso as tools vêm pelo servidor, sem o prefixo `desktop__`. Se não aparecerem, confira esse registro antes de concluir que o pacote sumiu. Caveat: o DC 0.3.x publica `inputSchema` sem `"type": "object"`; cliente SDK estrito recusa o catálogo inteiro (o cliente do chat contorna com schema tolerante em `desktop-commander-client.js`).

## VPS

Só site estático na VPS (`/opt/apps/mestre-do-pc`, `:7780` loopback atrás do Traefik); o launcher Windows continua no PC. Deploy, chave SSH e firewall (22/80/443): `docs/VPS-DEPLOY.md` — mas troque o caminho de PC citado lá pelo clone atual. Não reinicie a VPS para "tentar de novo".
