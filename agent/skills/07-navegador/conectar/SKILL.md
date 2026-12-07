---
name: conectar-navegador-mestre
description: Use antes de qualquer inspeção/automação de navegador pelo agente. Escolhe o canal (extensão Mestre ou Chrome DevTools MCP diag/act) e a disciplina de pageId.
---
Regras
- Browser MCP não aparece na lista de tools da sessão? = integração não configurada (mcp/diag.mcp.json e mcp/act.mcp.json existem, mas só valem quando ligadas no launcher). Informe; não simule.
- Alternativa local do app: a extensão do Mestre (v1.x) + bridge CDP (dsh-bridge) — mesmas regras de disciplina.
- Default: perfil DIAG (server `chrome-devtools-diag`, somente leitura). Ferramenta de input ausente confirma o perfil.
- Sessão ativa do usuário (`act-session`) só sob pedido explícito. Avise antes: o agente pode ver conteúdo/cookies das abas; se o provedor de IA for remoto, trechos/capturas podem ir para lá.
- `--autoConnect` e `--isolated` são mutuamente exclusivos. `--browser-url` na 9222 conflita com o isolamento — não use sem alinhar.

Fluxo
1. Objetivo/URL do usuário → 2. canal (extensão | diag | act) → 3. list_pages →
4. confirme URL+pageId explicitamente (jamais "a primeira da lista"/posição) →
5. nova tarefa = new_page; existente = select_page →
6. take_snapshot antes de interagir; uids só do snapshot MAIS recente.

Encerrar: feche somente páginas criadas por você. Reporte: canal, páginas, operações, confirmações e permissões negadas.
