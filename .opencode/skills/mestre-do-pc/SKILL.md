---
name: Mestre do PC
description: Diagnostica e opera o Windows pelos tools MCP do Mestre do PC (whitelist, status do launcher, operações, memória Obsidian e auditoria)
---

# Mestre do PC

Use esta skill quando a tarefa envolver diagnosticar, manter ou inspecionar **este PC Windows** pelo servidor MCP `mestre-do-pc` (launcher local em `http://127.0.0.1:7777`).

## Regras de segurança

- Toda operação administrativa passa pela whitelist `v10/allowed-operations.json`. Nunca invente comandos PowerShell nem tente rodar shell livre.
- Antes de executar algo que altera o sistema, consulte `classificar_comando` e peça confirmação explícita ao usuário quando a operação for destrutiva.
- `executar_comando_livre` só existe no Modo Livre (opt-in); não ative o modo livre por conta própria.
- Nunca peça nem exponha tokens (`MESTRE_LOCAL_MCP_TOKEN`, chaves de API). Eles ficam em `.env.local`.
- Resultados de operações são evidências: cite o id da operação e o resumo retornado.

## Ferramentas mais úteis do MCP

| Tool | Uso |
|---|---|
| `consultar_status_launcher` | Verifica se o launcher está online, versão e jobs ativos. |
| `listar_operacoes_disponiveis` | Lista as operações permitidas pela whitelist. |
| `classificar_comando` | Diz se um comando está permitido e se é destrutivo. |
| `run_operation` | Executa uma operação da whitelist por `id` + `params`. |
| `mestre_diagnosticar_saude_sistema` | Diagnóstico geral somente leitura da máquina. |
| `diag_system_checkup` | Checkup estruturado do sistema. |
| `consultar_logs_auditoria` | Lê os logs de auditoria do Mestre. |
| `buscar_na_web` / `perguntar_ia` | Pesquisa e perguntas à IA configurada. |
| `search_obsidian` / `sync_obsidian` | Memória local Obsidian. |

## Fluxo recomendado

1. Verifique o launcher com `consultar_status_launcher`. Se estiver offline, pare o diagnóstico e avise o usuário.
2. Para pedidos de diagnóstico, prefira operações de leitura primeiro (categoria Diagnóstico).
3. Para ações de correção, mostre o que será feito, confirme com o usuário e só então execute.
4. Resuma em português do Brasil, com os achados mais importantes primeiro.

Mais detalhes: `docs/OPENCODE.md`, `AGENTS.md` e `docs/MCP.md`.
