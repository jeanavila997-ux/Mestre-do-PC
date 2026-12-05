# Análise de Tendências (GitHub) + Relatórios (txt/pdf) — desenho

Data: 2026-12-05

## Objetivo

Criar a função principal do Mestre do PC de tendências: acessar o GitHub e analisar
repositórios em alta, bibliotecas, skills e repositórios antigos/novos, por janela de
tempo (1 dia, 7 dias, 30 dias) e os de maior estrelas; gerar relatórios em txt e pdf.

Material inicial do relatório: script de verificação de segurança Wi-Fi anexado por
Jean (`docs/1.1-PROMPTS PARA PERFIL AGENTOICO/Script de Verificação de Segurança.txt`).

## Decisões propostas

- Tool MCP `mestre_analisar_tendencias_github` (entrada em `EXTRA_TOOLS` em
  `mcp-server/index.js` + handler dedicado; módulo de fetch/relatório em
  `mcp-server/tools/github-trends.js`, espelhando o padrão `diag_system_checkup`).
- GitHub REST API (`api.github.com/search/repositories`) com janelas de tempo via
  qualificadores de `pushed` (>= data). Sem token → rate limit anônimo; `GITHUB_TOKEN`
  opcional via env.
- Geração de relatório: markdown estruturado → `.txt` (escrita em disco) e `.pdf`
  (writer mínimo de texto puro em Node, sem nova dependência).
- Chat: expor no `TOOLS_API` de `v10/chat-integrado/tools-api.js` (`/api/tools/:name`)
  para o painel de ferramentas e o loop de chat/Ollama.
- Menu: card que dispara a tool via HTTP do launcher e renderiza no output panel com
  exportação txt/pdf.
- Extensão: incluir no catálogo de ferramentas do `browser-extension` (tools-core/mestre-api).

## Proteções

- Somente leitura (GET) no GitHub; sem execução de código remoto.
- Termos de busca sanitizados (reaproveitar `sanitizeToolArgument`/`checkPromptInjection`).
- Conteúdo de repositório não vira instrução para o LLM (mesma política de fontes não
  confiáveis, como notas Obsidian).

## Validação

- `node --check` nos arquivos novos; suíte MCP focada no novo tool; `node scripts/validate.mjs --depth=quick`.

## Fora de escopo

- Execução de ações no GitHub (issues/PRs), deploy, automação agendada.
- Novas dependências de PDF: preferir writer puro em Node se o formato de texto bastar.
