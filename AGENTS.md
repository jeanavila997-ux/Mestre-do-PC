# AGENTS.md — Mestre do PC V10/V11

Instrução curta para agentes. Textos visíveis ao Jean em **pt-BR**; nomes de API, env vars e arquivos ficam em inglês.

**Em conflito, vence o executável** (`package.json`, `.github/workflows/ci.yml`, `v10/launcher.js`, `v10/operation-registry.js`), não a prosa. `CLAUDE.md` (raiz) importa este arquivo e só acrescenta correções; `.github/copilot-instructions.md` e `docs/CLAUDE.md` são secundários com trechos stale: `SECURITY.md`/`QWEN.md` na raiz (real: `docs/SECURITY.md`; `QWEN.md` não existe), `validate-v11.ps1`/`ativar-atualizar-tudo.ps1` na raiz (real: `scripts/`) e `CATS` hardcoded na UI (real: nav derivada de `/operations`). `docs/OPENCODE.md` também é instrução — carregada automaticamente pelo `.opencode/opencode.json` junto com `skills-globais/`. Segurança: `docs/SECURITY.md`; VPS: `docs/VPS-DEPLOY.md` (o caminho de PC citado lá está desatualizado).

## Onde trabalhar

- Há vários clones deste repo nesta máquina. **O catálogo de tools vem do launcher em :7777, não do diretório atual** — com launcher de outro clone no ar, tools somem ou ficam desatualizadas. Confira antes de operar:

```powershell
Invoke-RestMethod http://127.0.0.1:7777/ping   # {status, admin, state, activeJobs, version, pid} — admin = elevação real do processo
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -like '*launcher.js*' } | select ProcessId, CommandLine
```

- Remote real (`git remote -v`): `jeanavila997-ux/Mestre-do-PC`. Os campos `repository` dos `package.json` ainda dizem `Mestre-do-PC-V10` — não confie neles para git.
- `state: "busy"` / `activeJobs > 0` = job rodando; chamadas simultâneas voltam **429** "Limite de comandos simultâneos atingido." Serialize.
- Sempre `git status --short` no repo antes de mexer: há mudanças locais do usuário (incluindo arquivos centrais como `v10/index.html` e `v10/allowed-operations.json`); não descarte nem commite por conta própria. `git` não está no PATH da sessão — descubra com `Get-ChildItem "$env:LOCALAPPDATA\hermes\tools\git-*\cmd\git.exe"` e chame pelo caminho completo. O histórico deste clone está íntegro (`main` com commits; `git log`/`remote` funcionam).
- O `opencode.json` do usuário registra o MCP `mestre-do-pc` apontando para **um** clone específico (command/cwd/MESTRE_PROJETO_PATH). Se tools `mestre_*` sumirem ou divergirem do diretório atual, compare esse registro + `/ping` + processo — não presuma que o clone da sessão é o registrado.

## Arquitetura

```
cliente (UI / MCP / extensão / Notepad++ / mobile)
  → HTTP :7777 com X-Mestre-Client (+ token quando exigido)
  → v10/launcher.js
  → v10/operation-registry.js ← v10/allowed-operations.json
  → powershell.exe (só whitelist) → jobId; GET /run-status?id=
```

- `mcp-server/index.js` (stdio) **nunca** roda PowerShell: só chama o launcher. Operação da whitelist **não** se cadastra nele (deriva do registry via `buildMcpToolRegistry`/`buildMcpToolSchemas`); tool própria não-whitelist (IA, memória, diagnóstico; helpers em `mcp-server/tools/`) entra em `EXTRA_TOOLS` e é passada a `buildMcpToolSchemas(EXTRA_TOOLS)`.
- Fonte da verdade da whitelist: `v10/allowed-operations.json` + `v10/operation-registry.js` (`resolve()` aceita `{id}`, `{id, params}` ou `{cmd}` já cadastrado).
- Limites do launcher (constantes em `v10/launcher.js`): `MAX_CONCURRENT_JOBS=3`, `JOB_TIMEOUT_MS` 15 min, `JOB_RETENTION_MS` 30 min.
- Só escuta `127.0.0.1`; `MPC_HOST` diferente aborta na subida. Use sempre `127.0.0.1`, nunca `localhost` (no Windows resolve `::1`; o Ollama só tem IPv4 e vira timeout em vez de falha rápida).
- Três pacotes npm independentes (raiz, `mcp-server/`, `v10/`), cada um com lockfile e `node_modules` próprios; os três exigem Node `>=22.13.0` e estão na mesma versão — bump sincronizado nos 3 `package.json`. O `postinstall` da raiz reinstala só `mcp-server/`; `v10/` (`npm install` lá dentro) é separado e **não** é instalado no CI. `v10/` carrega `@wonderwhy-er/desktop-commander` e `@qwen-code/cua-sdk`.
- `mcp/*.mcp.json` = configs MCP por servidor (versionadas); `.mcp.json` da raiz é template com placeholder. Não grave token real em nenhum dos dois.
- Catálogo em **cache no processo** (`loadOperationRegistry`): edição pelas rotas de `/gerenciar-comandos.html` recarrega (`reloadRegistry`); edição manual de `allowed-operations.json` exige reiniciar o launcher e reconectar o MCP. JSON inválido impede o launcher de subir (MCP aparece como `CONNECTION_CLOSED`), mas um launcher já no ar segue com o catálogo antigo e esconde o problema — rode `node scripts/validate.mjs --depth=quick` após editar o JSON.
- Rotas: `v10/launcher.js` concentra o HTTP e delega a `v10/*-routes.js` (e `v10/chat-integrado/*-routes.js`) no formato `handleXRoutes(req, res, url, {...})` (`isAuthorized`, `allowedOrigin`, ±`sendJson`/`readBody`/`reloadRegistry`); rota nova segue esse formato e é ligada no `launcher.js`. Autorização/sessão/aprovações em `v10/security/`.
- Elevação: o launcher roda como usuário comum (`scripts/Register-MestreTask.ps1`, `RunLevel Limited`); operação `requerAdmin: true` abre UAC (`v10/elevacao.js` via `v10/ps-job.js`) e o job termina com código 10 (`aberto_como_admin` — só nesse contexto elevado; fora dele, 10 é falha comum) com o resultado real só na janela. `elevado: true` passa por `scripts/admin-tools.ps1`.

## UI (`v10/index.html`) — pegadinhas que quebram a página

- SPA de arquivo único, sem bundler: edite o HTML/CSS/JS servidos, não existe build.
- Todo o JS vive em **um único escopo**. Duplicar declaração (`const favorites`, por exemplo) gera `SyntaxError` e derruba a UI inteira. Antes de salvar, cheque sintaxe com `node --check` num `.mjs` extraído (ou abra a página e olhe o console).
- Sidebar `#nav` é gerada por `renderNav()` a partir de `homeCategories`: categorias de `/operations` (agrupadas por `category`, na ordem recebida) + `UI_ONLY` hardcoded. Item de menu escrito à mão não aparece ali.
- Abas são CSS puro: bloco declara `data-aba="..."` e some por `body[data-aba-ativa=...]`; a categoria entra na aba certa via `CATEGORIAS_POR_ABA` (rótulo normalizado, sem acento). A aba `busca` mostra as categorias mesmo fora da aba ativa.
- Favoritos **já existem**: `favorites` + `localStorage.mestre_v10_favs`, `toggleFavorite()`, `renderFavorites()`, `#favBar`/`#favList`, estrela `.fav-star`. Reuse; não invente segundo sistema nem funções sem conferir se existem.
- Há **dois** mobiles, não confunda: o local atual é `mobile/pwa/` servida pelo gateway separado `mobile/gateway/server.mjs` (`:8787`, senha+TOTP; ver `mobile/README.md`); `v10/mobile/` é a PWA antiga, sincronizada para o repo separado `mestre-do-pc-mobile` (`.github/workflows/sync-mobile-repo.yml`), e o launcher `:7777` responde 404 "Versão mobile removida." em `/mobile`.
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
node scripts/validate.mjs --depth=quick        # estático: node --check + JSON + registry (rode após editar allowed-operations.json)
pwsh scripts/validate-v11.ps1                  # só sintaxe/estilo PowerShell (fica em scripts/, não na raiz)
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

`.github/workflows/security.yml` (push/PR, semanal): Gitleaks com histórico completo + dependency-review (PR falha em advisory `high`) + npm-audit informativo. Segredo commitado vira achado de CI.

## Testes — pegadinhas

- Runner: `node --test --test-concurrency=1`. Sem Jest.
- `npm test` da raiz cobre só `test/mestre-cli.test.js` + a suíte do `mcp-server/`; os demais `test/*.test.mjs` da raiz (hoje: serpapi, brand-monitor, calculadora-llm, mcp-client-installer, ollama-model-menu) rodam manualmente com `node --test test/<arquivo>`.
- **Pare o launcher de produção (:7777) antes de `npm test`.**
- A suíte escreve em `logs/audit/` real; só alguns testes isolam via `MESTRE_AUDIT_LOG_DIR` (ex.: `diagnosticar-saude.test.js`).
- `desktop-commander-client.test.js`: 1º spawn frio (~22 s) estoura o timeout de conexão de 20 s; com cache ~2 s. Rode de novo antes de investigar.
- Porte de API nova: 403 sem `X-Mestre-Client`, URL GitHub inválida → 400, GET com shape estável.

## Regras duras

1. Nunca passe input do usuário direto ao PowerShell: `sanitizeToolArgument()` (`mcp-server/security.js`) aceita só `[a-zA-Z0-9_. -]`, 1–128 chars — camada MCP. A barreira de **todos** os clientes é `validateParam()` no launcher (`v10/operation-registry.js`): além da regex ancorada do template, bloqueia valor começando com `-`, aspas/travessões tipográficos, metacaracteres ($, `, |, <, >, ') e controles. Prompt passa por `checkPromptInjection()` antes do Ollama.
2. Operação nova = entrada em `v10/allowed-operations.json` (`id`, `title`, `category`, `destructive`, `description`, `command` ou `pattern`+`params` com regex ancorada `^...$`) + teste de contrato. **Não edite esse JSON sem o Jean confirmar.**
   ⚠️ Divergência conhecida: `vt_file_scan` (upload ao VirusTotal) está descrita como "DESATIVADA DE PROPÓSITO", mas **não tem** `"enabled": false` — e o registry trata ausência como habilitada (`tpl.enabled !== false`), então hoje ela resolve e está no registry MCP. Não ative nem desative por conta própria; escale ao Jean.
3. Não reabra `file://`, CORS `*` nem remova validação de Origin. Clientes aceitos: `mcp`, `v10-web`, `browser-extension`, `notepad-plus-plus`; origens extras: `MESTRE_EXTENSION_ORIGINS` (extensão) e `MESTRE_MOBILE_ORIGINS` (`v10-web` cross-origin via proxy/túnel, que ainda exige o header `X-Mestre-Mobile-Token` = `MESTRE_MOBILE_TOKEN` — fail-closed sem ele; o dashboard em loopback direto exige `X-Mestre-Session` da execução, injetado na página servida) em `v10/launcher.js`. Alterar a whitelist (`/operations` com POST/PUT/DELETE) e usar `desktop__*` pelo painel exigem login de administrador; pela IA, `desktop__*` e operação destrutiva exigem aprovação de uso único, também no `/mcp`.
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
| `MESTRE_MOBILE_TOKEN` | — | Header `X-Mestre-Mobile-Token` exigido do `v10-web` que não é loopback direto; vazio nega tudo fora do loopback direto |
| `MESTRE_SOUL_DIR` | — | isola writes de `/soul*` nos testes (`v10/soul-routes.js`) |
| `MESTRE_AUDIT_LOG_DIR` | `logs/audit` | suíte escreve no real salvo quando isolada |
| `MESTRE_SCOPE_GATE` | `0` | `1` torna escopo obrigatório para `browser_sw_stop`/`unregister`/`vt_scan_upload`; escopo informado é sempre validado (fail-closed) |
| `OLLAMA_MODEL` | perfil ativo | launcher + MCP. `MESTRE_CLI_MODEL` é outro: só a CLI (`npm run ia`) |
| `MESTRE_MODO_LIVRE` | vazio | sem efeito: o Modo Livre começa desligado; liga pelo painel com login ou por aprovação |

- npm 11.x: script de instalação de dependência é **opt-in** — só roda postinstall quem tem entry em `allowScripts` no `package.json` do pacote (hoje: `@qwen-code/cua-sdk` raiz/v10 e `@wonderwhy-er/desktop-commander` v10). Entry com versão (`pkg@x.y.z`) deixa de casar após bump — atualize junto (`npm install-scripts ls` lista pendentes; `approve <pkg>` libera). Pins de transitivas ficam nos `overrides` de cada `package.json`; `npm audit fix` não as mexe — edite a versão à mão, depois `npm install` e `npm test`.

## Operações especiais

- Turbo: `turbo_pc_otimizar` (whitelist) já passa `-Confirmar`; `mestre_turbo_otimizar` do chat integrado exige `confirmar=true`. Backup com `desfazer.ps1` em `Projetos\_arquivo\turbo-AAAAMMDD`. Nunca esvazia lixeira nem apaga Downloads/Documentos/Desktop, modelos Ollama ou cache npm; o diagnóstico só lê `AutomaticManagedPagefile` (não altera pagefile, não reinicia o PC nem encerra processos).
- Desktop Commander: pacote pinado em `v10/package.json`, resolvido de `v10/node_modules/@wonderwhy-er/desktop-commander/dist/index.js` pelo cliente do chat. Pin declarado ≠ pacote instalado: se `v10/node_modules` nem existir neste clone, rode `npm install` dentro de `v10/` antes de concluir que o pacote sumiu. No chat integrado, cliente próprio (`desktop-commander-client.js`) com prefixo `desktop__`. Não presuma registro global no OpenCode: confira `~/.config/opencode/opencode.json` (`mcp.servers.desktop-commander`, quando houver, deve apontar para esse `dist/index.js` local — não para `npx @latest` — e aí as tools vêm pelo servidor, sem o prefixo `desktop__`) antes de concluir que o pacote sumiu. Caveat: o DC 0.3.x publica `inputSchema` sem `"type": "object"`; cliente SDK estrito recusa o catálogo inteiro (o cliente do chat contorna com schema tolerante em `desktop-commander-client.js`).

## VPS

Só site estático na VPS (`/opt/apps/mestre-do-pc`, `:7780` loopback atrás do Traefik); o launcher Windows continua no PC. Deploy, chave SSH e firewall (22/80/443): `docs/VPS-DEPLOY.md` — mas troque o caminho de PC citado lá pelo clone atual. Não reinicie a VPS para "tentar de novo".
