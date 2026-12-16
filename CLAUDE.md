# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

As regras, os comandos, as pegadinhas de UI/teste e as variáveis de ambiente estão no `AGENTS.md`, importado abaixo. O que vem depois da importação só acrescenta ou corrige. Se algo aqui ou lá divergir do código, vale o código.

@AGENTS.md

## Validação rápida

```powershell
node scripts/validate.mjs --depth=quick   # JSON, consistência do registry e node --check
pwsh scripts/validate-v11.ps1             # só sintaxe/estilo PowerShell
```

Rode o `--depth=quick` depois de mexer em `v10/allowed-operations.json`. Um erro de sintaxe nesse arquivo impede o launcher de subir e o MCP de conectar (aparece como `CONNECTION_CLOSED`). Um launcher que já estava no ar segue com o catálogo antigo, o que esconde o problema.

O catálogo fica em cache no processo (`loadOperationRegistry`). O launcher recarrega quando a edição passa pelas rotas de `/gerenciar-comandos.html`; depois de editar o JSON à mão, reinicie o launcher e reconecte o MCP.

## Arquitetura além do diagrama

- **Catálogo** (`allowed-operations.json`): duas listas. `operations` (comando literal) e `templates` (`pattern` com `{{NOME}}` e uma regex por parâmetro em `params`). `operation-registry.js` aceita `{id}`, `{id, params}` ou `{cmd}` idêntico ao catálogo, e deriva dele as tools e os `inputSchema` do MCP.
- **Duas camadas de validação de parâmetro**: `sanitizeToolArgument()` (`mcp-server/security.js`) no lado MCP e `validateParam()` (`operation-registry.js`) no launcher, que além da regex do template bloqueia metacaracteres, aspas tipográficas e valor começando com `-`. O launcher é a barreira que vale para todos os clientes.
- **Rotas**: `v10/launcher.js` concentra o HTTP e delega a módulos `v10/*-routes.js` (e `v10/chat-integrado/*-routes.js`) no formato `handleXRoutes(req, res, url, { isAuthorized, allowedOrigin })`. Rota nova segue esse formato e é ligada no `launcher.js`. A autorização (origem, sessão, aprovações) está em `v10/security/`.
- **Elevação**: o launcher roda como usuário comum (`scripts/Register-MestreTask.ps1`, `RunLevel Limited`; `admin: false` no `/ping` é o normal). Operação com `requerAdmin: true` abre uma janela com UAC (`v10/elevacao.js`), o job termina com código 10 (`aberto_como_admin`) e o resultado real fica só nessa janela. O mesmo vale para as marcadas com `elevado: true`, que passam por `scripts/admin-tools.ps1`.
- **Jobs**: o comando é embrulhado por `v10/ps-job.js`, que define os códigos de saída.
- **MCP**: além das tools derivadas do catálogo, `mcp-server/index.js` tem `EXTRA_TOOLS` próprias (IA, memória, diagnóstico; helpers em `mcp-server/tools/`). A regra "não cadastre tool no `index.js`" vale para operação PowerShell da whitelist.

## Documentos desatualizados

`.github/copilot-instructions.md`, `docs/CLAUDE.md` e o `README.md` repetem parte do `AGENTS.md` e ficaram para trás em alguns pontos: `validate-v11.ps1` e `ativar-atualizar-tudo.ps1` ficam em `scripts/`, não na raiz; o arquivo de segurança é `docs/SECURITY.md`; o launcher não roda elevado por padrão.
