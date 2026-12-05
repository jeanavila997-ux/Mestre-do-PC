# GitHub Trends + Relatórios txt/pdf — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the main trend-analysis feature to the Mestre do PC: a GitHub trends MCP tool plus txt/pdf report generation, exposed in the menu, chat, and extension.

**Architecture:** Read-only GitHub REST fetch inside a new MCP tool (`mestre_analisar_tendencias_github`) with markdown→txt/pdf report generation, exposed via MCP EXTRA_TOOLS, chat tools API and launcher-driven UI menu.

**Tech Stack:** Node 22 ESM (`node:` imports), MCP SDK, launcher HTTP, vanilla-JS SPA; zero new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-github-trends-design.md`

## Global Constraints

- Commits: `feat:`, `fix:`, `docs:`, `chore:`, `security:` (pt-BR subject, lowercase).
- User-visible strings in pt-BR; code identifiers/protocols/env vars in English.
- ESM puro (`"type": "module"`, imports `node:`); sem `require`.
- MCP server nunca executa comandos; tool de tendências é read-only.
- Sem novas dependências sem aprovação; preferir writer de PDF puro em Node.

## Review Focus

- Security: sanitização de termos de busca antes da URL do GitHub; ausência de execução remota; política de conteúdo não confiável.
- Integration: a tool existe no MCP, no `/api/tools` do chat e no card do menu e na extensão com o mesmo nome/args.
- Report: txt/pdf gerados a partir do mesmo markdown; janelas (1d/7d/30d/todos) aplicadas corretamente.

---

## Tasks

### Task 1: Módulo puro de tendências GitHub

**Files:**
- Create: `mcp-server/tools/github-trends.js`
- Test: `mcp-server/test/github-trends.test.js`

**Interfaces:**
- Produces: `fetchTrendingRepos({ window, query, fetchImpl })` → `{ window, query, fetchedAt, repos }`; `buildTrendsMarkdown(result)` → string; conjunto de janelas aceitas (`1d`, `7d`, `30d`, `all`).
- Consumes: nenhum (módulo puro; `fetchImpl` injetável para testes).

- [ ] **Step 1: Write the failing tests**

```js
// mcp-server/test/github-trends.test.js (node:test + node:assert/strict)
// fetchTrendingRepos com janela "7d" e fetch fake → repos normalizados
// fetchTrendingRepos com janela inválida → erro
// buildTrendsMarkdown produz markdown com top 50 e janela
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd mcp-server && node --test test/github-trends.test.js
```

Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implement `mcp-server/tools/github-trends.js`**

Um-liner de abordagem: módulo ESM com fetch injetável, janelas como datas ISO derivadas de `Date.now()`, e montagem de markdown a partir dos itens retornados.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd mcp-server && node --test test/github-trends.test.js
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add mcp-server/tools/github-trends.js mcp-server/test/github-trends.test.js
git commit -m "feat: modulo puro de tendencias github"
```

---

### Task 2: Tool MCP `mestre_analisar_tendencias_github`

**Files:**
- Modify: `mcp-server/index.js` (entrada em `EXTRA_TOOLS` + handler em `CallToolRequestSchema`)

**Interfaces:**
- Consumes: `fetchTrendingRepos` / `buildTrendsMarkdown` do Task 1.
- Produces: tool MCP com `inputSchema` `{ window?, query? }`; retorna markdown + caminhos de artefatos (txt/pdf).

- [ ] **Step 1: Write failing test** via MCP client contra mock launcher (padrão de `mcp-server/test/diagnosticar-saude.test.js`) chamando `mestre_analisar_tendencias_github` com janela válida.

- [ ] **Step 2: Run test → FAIL.**

- [ ] **Step 3: Implement** entrada do tool + handler no MCP server (read-only; usa módulo do Task 1; gera txt via fs e pdf via writer puro).

- [ ] **Step 4: Run test → PASS.**

- [ ] **Step 5: Commit.**

---

### Task 3: Ferramenta no chat (`/api/tools`)

**Files:**
- Modify: `v10/chat-integrado/tools-api.js`

**Interfaces:**
- Consumes: módulo do Task 1.
- Produces: entrada `mestre_analisar_tendencias_github` em `TOOLS_API` (herda `TOOL_NAMES` automaticamente).

- [ ] **Step 1: Write failing test** cobrindo o dispatcher (`executarTool`) para a nova tool.

- [ ] **Step 2: Run test → FAIL.**

- [ ] **Step 3: Implement** entrada delegando ao módulo.

- [ ] **Step 4: Run test → PASS.**

- [ ] **Step 5: Commit.**

---

### Task 4: Menu + output panel com exportação txt/pdf

**Files:**
- Modify: `v10/index.html`

**Interfaces:**
- Consumes: `/api/tools/mestre_analisar_tendencias_github` (via fetch do launcher com `X-Mestre-Client: v10-web`).
- Produces: card/menu no UI (`UI_ONLY`) que dispara a análise, mostra o markdown no output panel e oferece exportação txt/pdf.

- [ ] **Step 1: Escrever teste de fumaça** (ou ajuste no `scripts/validate.mjs`) cobrindo a nova entrada do menu.

- [ ] **Step 2: Implementar** o card + handler no SPA.

- [ ] **Step 3: Verificar** com `node scripts/validate.mjs --depth=quick`.

- [ ] **Step 4: Commit.**

---

### Task 5: Extensão

**Files:**
- Modify: `browser-extension/tools.html`, `browser-extension/tools.js`, `browser-extension/mestre-api.js` (ou `tools-core.js`).

**Interfaces:**
- Consome: endpoint `/api/tools/mestre_analisar_tendencias_github` do launcher.
- Produces: disparo da análise a partir do painel da extensão.

- [ ] **Step 1: Implementar** botão/fluxo na extensão.

- [ ] **Step 2: Rodar** `node build.js chrome` + testes existentes (`browser-extension`).

- [ ] **Step 3: Commit.**

---

### Task 6: Validação final unificada

**Files:**
- Test: `mcp-server/test/github-trends.test.js`.

- [ ] **Step 1:** `node --check` nos arquivos Node tocados.
- [ ] **Step 2:** `npm test` no `mcp-server/`.
- [ ] **Step 3:** `node scripts/validate.mjs --depth=quick`.
- [ ] **Step 4: Commit.**

---

## Self-Review (do plan writer)

- **Spec coverage:** todas as seções da spec têm task (tool MCP, chat, menu, extensão, relatório txt/pdf; janelas cobertas no Task 1/2; segurança citada nos constraints).
- **Step scan:** cada step grava exatamente uma ação verificável; corpos de código só onde a abordagem decide (ex.: módulo do Task 1).
- **Type consistency:** `fetchTrendingRepos({ window, query, fetchImpl })` usado por Task 2/3 sem renomeações previstas.
- **Review Focus:** coberto (security/integration/report).
- **Proportion:** plano ~tarefas pequenas sobre spec curta — ok.

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-12-05-github-trends.md`.**

Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** — fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end.
- **Native** — I implement every task myself in this session, then one fresh reviewer on the most capable model checks the whole branch.

**For this plan I recommend Native**, because the tasks are tightly coupled through the module interfaces and the total surface is small.

Does the plan capture what you want, and which approach should we use?
