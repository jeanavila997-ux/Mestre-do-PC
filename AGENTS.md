# AGENTS.md — Mestre do PC V10/V11

Instrução curta para agentes. Textos visíveis ao Jean em **pt-BR**; nomes de API, env vars e arquivos ficam em inglês. Docs paralelos que precisam concordar com este arquivo: `docs/CLAUDE.md`, `.github/copilot-instructions.md` e `docs/SECURITY.md` (não existe `SECURITY.md` na raiz). VPS: `docs/VPS-DEPLOY.md`.

## Onde trabalhar

- Repo: `C:\Users\jeanc\Programas\Mestre-do-PC`, remote `jeanavila997-ux/Mestre-do-PC`, branch `main`, versão 11.2.1. Existem outros clones do mesmo projeto nesta máquina — não presuma qual está no ar.
- **O catálogo de tools vem do launcher que estiver escutando em :7777, não do diretório atual.** Com launcher de outro clone no ar, tools somem ou aparecem desatualizadas. Confira antes de operar:

```powershell
Invoke-RestMethod http://127.0.0.1:7777/ping   # {status, state, activeJobs, version, pid}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -like '*launcher.js*' } | select ProcessId, CommandLine
```

- `state: "busy"` / `activeJobs > 0` = job rodando; chamadas `mestre_*` simultâneas voltam 429 "Limite de comandos simultâneos". Serialize.
- Sempre `Set-Location` no repo antes de `git`. Há mudanças locais do usuário (hoje: `v10/allowed-operations.json`); não descarte nem commite por conta própria.
- O `opencode.json` do usuário (`~/.config/opencode/`) **não** registra MCP deste repo. Não presuma que dá para ler arquivos via tools `mestre_*`; use as ferramentas de arquivo locais.

## Arquitetura

```
cliente (UI / MCP / extensão / Notepad++ / mobile)
  → HTTP :7777 com X-Mestre-Client (+ token quando exigido)
  → v10/launcher.js
  → v10/operation-registry.js ← v10/allowed-operations.json
  → powershell.exe (só whitelist) → jobId; GET /run-status?id=
```

- `mcp-server/index.js` (stdio) **nunca** roda PowerShell: só chama o launcher. Não cadastre tool nele; a lista e os schemas são derivados do registry.
- Fonte da verdade da whitelist: `v10/allowed-operations.json` + `v10/operation-registry.js`.
- Launcher (`v10/launcher.js:111-113`): máx. 3 jobs, timeout 15 min, retenção 30 min.
- Só escuta `127.0.0.1`; `MPC_HOST` diferente aborta. Use `127.0.0.1`, nunca `localhost`: no Windows resolve `::1` e o Ollama só tem IPv4, virando timeout em vez de falha rápida.
- Três pacotes npm independentes: raiz, `mcp-server/` e `v10/` — cada um com `package.json`, lockfile e `node_modules` próprios. `v10/` carrega `@wonderwhy-er/desktop-commander` e `@qwen-code/cua-sdk`; o `postinstall` da raiz reinstala `mcp-server/`.
- `mcp/*.mcp.json` são configs de servidores MCP (um por servidor) e `.mcp.json` da raiz é template com credenciais placeholder. Ambos são versionados: não grave token real neles.
- `pageId` do chrome-devtools-mcp é 1-based.

## UI (`v10/index.html`) — pegadinhas que quebram a página

- SPA de arquivo único, sem bundler: edite o HTML/CSS/JS servidos, não existe build.
- Todo o JS da página vive em **um único escopo**. Duplicar declaração (`const favorites`, por exemplo) gera `SyntaxError` e derruba a UI inteira, não só a função. Antes de salvar, cheque sintaxe:

```powershell
node --check <script-extraido>.mjs   # ou abra a página e olhe o console
```

- Sidebar `#nav` é gerada por `renderNav()` a partir de `homeCategories`: categorias vindas de `/operations` (agrupadas por `category`) na ordem recebida, mais `UI_ONLY` hardcoded. Não escreva item de menu à mão esperando que apareça ali.
- Abas (Início / Comandos / Rede / Segurança / IA) são CSS puro: cada bloco declara `data-aba="..."` e some por `body[data-aba-ativa=...]`. Seção nova só aparece na aba certa se estiver no container com `data-aba` correspondente; a categoria entra na aba via `CATEGORIAS_POR_ABA` (comparação por rótulo normalizado, sem acento).
- Favoritos **já existem**: `favorites` + `localStorage.mestre_v10_favs`, `toggleFavorite()`, `renderFavorites()`, barra `#favBar`/`#favList` e estrela `.fav-star` em cada comando. Reuse isso; não invente um segundo sistema nem funções como `openIA()` sem conferir se existem.
- `v10/mobile/` é PWA separado, com `index.html` e `app.js` próprios: mudar o menu do desktop não muda o celular.
- `v10/chat-integrado/chat-integrado.html` tem CSP `script-src 'self'` **sem** inline — JS novo ali precisa ser arquivo externo (é por isso que `chat-integrado-boot.js` existe). Em `v10/index.html` o launcher serve `script-src 'self' 'unsafe-inline'`, então inline funciona.
- Chat da UI fica em `v10/chat-integrado/`; `v10/chat/Soul.md` é a persona e o módulo em `v10/chat/` só serve `example-integration.html`.

## Comandos (pwsh, da raiz)

```powershell
# launcher local
pwsh mcp-server/check-status.ps1
pwsh mcp-server/start-launcher.ps1     # sobe node oculto, sem UAC; admin vem da tarefa agendada
pwsh scripts/restart-launcher.ps1      # reinicia só o launcher, não mata todo Node
pwsh scripts/watchdog-launcher.ps1     # probe/reanimação manual; watchdog vivo é scripts\watchdog-loop.ps1 (60 s, invisível, auto-inicia via mestre-watchdog.vbs no Startup do usuário) — log em logs\watchdog.log

# testes
npm test                               # raiz: test/mestre-cli.test.js + suíte do mcp-server
cd mcp-server; npm ci; npm test        # node --test --test-concurrency=1
node --test test/whitelist-enforcement.test.js
node --test --test-name-pattern "sanitize"
node --check ..\v10\launcher.js

# validação unificada (default = full: quick + npm test + PowerShell + smoke do HTML)
node scripts/validate.mjs
node scripts/validate.mjs --depth=quick   # só checagem estática
node scripts/validate.mjs --depth=ci      # full com saída JSON

# CLI / IA / turbo
npm run cli:status
npm run ia -- "Analise a arquitetura do Mestre do PC"
npm run turbo:diagnostico

# extensão e VPS
cd browser-extension; node build.js chrome; node build.js firefox
pwsh -NoProfile -File scripts/deploy-vps.ps1 -SkipRemote
pwsh -NoProfile -File scripts/deploy-vps.ps1
```

CI (`.github/workflows/ci.yml`): Windows, Node 22.x/24.x, `npm ci --ignore-scripts` na raiz e em `mcp-server/`, `npm test -- --test-timeout=180000` no mcp-server, `node --check` numa lista fixa de entrypoints e `node --test` em 8 arquivos (`v10/security/*`, `deploy/vps`, `mobile/gateway`, `scripts/proxy-lan-mobile`, `v10/elevacao`). Entrypoint novo só é validado no CI se for adicionado lá. O `--ignore-scripts` evita o postinstall do `@qwen-code/cua-sdk` (Authenticode falha no Actions) e o da raiz, que reinstala o mcp-server.

## Testes — pegadinhas

- Runner: `node --test --test-concurrency=1`. Sem Jest.
- **Pare o launcher de produção (:7777) antes de `npm test`**; a suíte sobe launchers próprios.
- A suíte escreve em `logs/audit/` real (só `diagnosticar-saude.test.js` usa `MESTRE_AUDIT_LOG_DIR`).
- `desktop-commander-client.test.js`: primeiro spawn frio ~22 s estoura o timeout de 20 s; com cache ~2 s. Repita antes de investigar.
- Smoke de API nova: 403 sem `X-Mestre-Client`, URL GitHub inválida → 400, GET com shape estável.

## Regras duras

1. Nunca passe input do usuário direto ao PowerShell: `sanitizeToolArgument()` em `mcp-server/security.js` aceita só `[a-zA-Z0-9_. -]`, 1–128 chars. Prompt passa por `checkPromptInjection()` antes do Ollama.
2. Operação nova = entrada em `v10/allowed-operations.json` (`id`, `title`, `category`, `destructive`, `description`, `command` ou `pattern`+`params` com regex ancorada `^...$`) + teste de contrato. Não edite esse JSON sem o Jean confirmar — e nunca reative operação marcada `"enabled": false` por conta própria (há uma de upload ao VirusTotal desativada de propósito).
3. Não reabra `file://`, CORS `*` nem remova validação de Origin. Clientes aceitos: `mcp`, `v10-web`, `browser-extension`, `notepad-plus-plus`; origens extras em `v10/security/origin-policy.js` (env: `MESTRE_EXTENSION_ORIGINS`, `MESTRE_MOBILE_ORIGINS`).
4. Auth: `mcp` → `X-Mestre-Mcp-Token` (obrigatório, gerado em `.env.local`); extensão → `X-Mestre-Extension-Token`; Notepad++ → `X-Mestre-Npp-Token` (`/npp` devolve 501 sem token). Login ChatGPT é chave `sk-…` validada na API da OpenAI, não OAuth; fica no `localStorage` do browser.
5. Não comite segredos (`.env`, `.keys/`, tokens, `sk-…`). Use `MESTRE_PROJETO_PATH`, nunca paths pessoais em scripts/HTML versionados.
6. Não desabilite Defender nem crie exclusões sem pedido. Não espalhe arquivos: desktop só recebe `.lnk`; staging VPS em `dist/vps-bundle/`.
7. ESM puro (`"type": "module"`), imports `node:`; sem `require`.
8. `dist/site/` entra no Git (Pages); `dist/vps-bundle/` não. Lockfiles npm da raiz e de `mcp-server/` entram; `yarn.lock`/`pnpm-lock.yaml` não. Commits em pt-BR, minúsculas: `feat:`, `fix:`, `docs:`, `security:`.

## Ambiente

| Var | Default | Nota |
|---|---|---|
| `MESTRE_PROJETO_PATH` | dir do launcher | raiz para git/logs/export; nunca hardcode |
| `MESTRE_BASE_URL` | `http://127.0.0.1:7777` | lida pelo `mcp-server`, não pelo launcher |
| `MPC_PORT` / `MPC_HOST` | `7777` / `127.0.0.1` | HOST ≠ loopback → crash |
| `MESTRE_LOCAL_MCP_TOKEN` | gerado no 1º boot | `.env.local` é gitignored; libera tools de DB |
| `MESTRE_SOUL_DIR` | — | isola writes de `/soul*` nos testes (`v10/soul-routes.js`) |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | IPv4; com `OLLAMA_API_KEY` vira cloud |
| `MESTRE_MODO_LIVRE` | vazio | `1` liga Modo Livre (opt-in, aprovação por execução) |

- npm 11/12 bloqueia postinstall de `@wonderwhy-er/desktop-commander`, `puppeteer` e `sharp` — não quebra a suíte. Pin das transitivas fica nos `overrides` de cada `package.json` (raiz, `mcp-server/`, `v10/`); `npm audit fix` não as mexe — edite a versão manualmente, depois `npm install` e `npm test`.

## Operações especiais

- Turbo: `turbo_pc_otimizar` em `allowed-operations.json` já passa `-Confirmar`; `mestre_turbo_otimizar` do chat integrado exige `confirmar=true`. Backup em `%USERPROFILE%\Projetos\_arquivo\turbo-AAAAMMDD` com `desfazer.ps1`. Nunca esvazia lixeira, apaga Downloads/Documentos/Desktop, modelos Ollama ou cache npm; pagefile fica automático; não reinicia PC nem encerra processos.
- Desktop Commander: pacote instalado em `v10/node_modules`, mas **não** registrado como servidor MCP no OpenCode. O cliente em `v10/chat-integrado/desktop-commander-client.js` usa o prefixo `desktop__`.

## VPS

Site estático em `/opt/apps/mestre-do-pc`, porta 7780 só em loopback atrás do Traefik; o launcher Windows continua no PC. SSH `root@72.62.11-116` com `%USERPROFILE%\.ssh\id_ed25519_vps` (Host `srv1483039`); a chave pública precisa estar no hPanel antes de conectar. Firewall só 22/80/443. Não reinicie a VPS para "tentar de novo".
