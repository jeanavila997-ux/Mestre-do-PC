# Mestre do PC MCP: diagnóstico e manutenção do Windows para agentes de IA

> Conecte Claude Code, Codex, VS Code ou qualquer cliente MCP a centenas de operações de diagnóstico e manutenção do Windows. O agente pede, o launcher executa somente o que está na whitelist, e o que é destrutivo espera a sua aprovação.

Roda localmente, por `stdio`. Requisitos: Windows e Node.js `>= 22.13.0`. Conferido em 11/12/2026, versão 11.2.1. Em caso de divergência, vale o código.

## Instalação

Na raiz do projeto, instale as dependências e suba o launcher:

```powershell
npm --prefix mcp-server install
.\Iniciar-Mestre.bat
```

Depois, registre o servidor no seu cliente. Os comandos usam `$raiz`:

```powershell
$raiz = (Get-Location).Path
```

**Claude Code**

```powershell
claude mcp add mestre_do_pc -s user -e "MESTRE_PROJETO_PATH=$raiz" -- node "$raiz\mcp-server\index.js"
```

**Codex**

```powershell
codex mcp add mestre_do_pc --env "MESTRE_PROJETO_PATH=$raiz" -- node "$raiz\mcp-server\index.js"
```

**Claude Desktop, Cursor e outros** (arquivo de configuração com `mcpServers`)

```json
{
  "mcpServers": {
    "mestre_do_pc": {
      "command": "node",
      "args": ["<raiz>\\mcp-server\\index.js"],
      "env": { "MESTRE_PROJETO_PATH": "<raiz>" }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "mestre_do_pc": {
      "type": "stdio",
      "command": "node",
      "args": ["<raiz>\\mcp-server\\index.js"],
      "env": { "MESTRE_PROJETO_PATH": "<raiz>" }
    }
  }
}
```

**Vários clientes de uma vez** (OpenCode, Claude Code, Claude Desktop, Cline, Codex e Grok). Registra o servidor com o nome `mestre-do-pc`; simule antes com `-WhatIf`:

```powershell
pwsh ./scripts/instalar-mcp-clientes.ps1 -WhatIf
```

Detalhes em [mcp-clientes/README.md](mcp-clientes/README.md).

## Primeiro teste

Peça ao agente:

- "Como está o meu PC agora?"
- "O UAC está ativo?"
- "Faça um ping em 127.0.0.1."
- "O comando `winget upgrade` é permitido? Não execute."

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `consultar_status_launcher` | Mostra se o launcher responde, com CPU, RAM e disco |
| `listar_operacoes_disponiveis` | Lista o catálogo; filtra por `categoria` ou `destrutivas` |
| `classificar_comando` | Diz se um comando é permitido e destrutivo, sem executar |
| `relatorio_completo_pc` | Relatório geral do PC |
| `<id da operação>` | Cada operação do catálogo é uma ferramenta, ex.: `verificar_uac_ativo` |
| `<id do modelo>` | Operação com parâmetro validado, ex.: `ping_host` com `{"host": "127.0.0.1"}` |
| `perguntar_ia`, `resumir_texto_ia`, `buscar_na_web` | IA no Ollama e busca no DuckDuckGo |
| `memory_*`, `sync_obsidian`, `search_obsidian`, `operon_*` | Memórias persistentes, notas e Operons |
| `chrome_*`, `browser_sw_*` | Chrome DevTools e service workers |
| `vt_*` | VirusTotal: consulta por hash e envio de arquivo |
| `enviar_webhook_*`, `consultar_logs_auditoria` | Discord, Teams, Slack e logs de auditoria |

A tabela é um resumo. A cópia em `Jean` publicou 802 ferramentas na conferência.

## Segurança

- **Whitelist:** o launcher só executa o que está em `v10/allowed-operations.json`.
- **Aprovação humana:** operações destrutivas pedidas pelo MCP esperam até 2 minutos pela sua aprovação em `http://127.0.0.1:7777`. Cada aprovação vale uma vez.
- **Fora da whitelist:** `executar_comando_livre` e `definir_modo_livre` também pedem aprovação.
- **Token local:** o launcher gera `MESTRE_LOCAL_MCP_TOKEN` em `.env.local` e o servidor o lê dali. Não o copie para arquivos versionados.
- **Parâmetros:** valores que começam com `-` ou contêm `$`, `` ` ``, `|`, `<`, `>`, aspas simples ou caracteres de controle são rejeitados.
- **Atenção:** `chrome_*`, `nexo_*` e `enviar_webhook_*` não passam por essa aprovação. Revise essas chamadas no cliente.

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `MESTRE_PROJETO_PATH` | vazio | Raiz usada por Git, PDFs e relatórios |
| `MESTRE_BASE_URL` | `http://127.0.0.1:7777` | Endereço do launcher |
| `MESTRE_LOCAL_MCP_TOKEN` | lido de `.env.local` | Autenticação no launcher |
| `MESTRE_OBSIDIAN_VAULT` | vazio | Vault do Obsidian |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | API do Ollama |
| `OLLAMA_MODEL` | definido pelo perfil | Modelo padrão |
| `MESTRE_SCOPE_GATE` | desligado | Com `1`, ações como `browser_sw_stop` exigem arquivo de escopo |

Demais variáveis do Ollama: [mcp-server/README.md](../mcp-server/README.md).

Para clientes HTTP, o launcher atende `POST /mcp` na porta 7777, com `Content-Type: application/json` e o cabeçalho `X-Mestre-Mcp-Token` (ou `Authorization: Bearer`). `GET /mcp-status` mostra o estado.

## Como funciona

```
cliente MCP
  → mcp-server/index.js            (stdio)
  → HTTP 127.0.0.1:7777            (launcher: v10/launcher.js)
  → v10/operation-registry.js  ←  v10/allowed-operations.json
  → powershell.exe                 (somente a whitelist)
```

O servidor MCP não executa as operações do catálogo; ele pede ao launcher, que **precisa estar no ar**.

Para acrescentar uma ferramenta, cadastre a operação no `allowed-operations.json` com `id` único, `title`, `category`, `command` e `destructive`. Depois, reinicie o launcher e reconecte o cliente.

## Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `Connection closed` | O servidor caiu ao iniciar, por exemplo por JSON inválido no catálogo | Rode `node <raiz>\mcp-server\index.js` e leia o erro; se ficar aguardando, subiu bem (`Ctrl+C` encerra) |
| `Tool not found: <nome>` | O catálogo da cópia registrada não tem a ferramenta | Confira o caminho no registro do cliente |
| `Operação '<id>' não encontrada` | O launcher usa um catálogo sem essa operação | Compare os dois `allowed-operations.json` |
| `aguardando aprovação` | Operação destrutiva sem resposta | Aprove na interface e repita |
| `Limite de comandos simultâneos atingido` | Já há 3 trabalhos em execução | Espere e chame um de cada vez |
| `Cliente não autorizado` | Token ausente ou diferente | Confira `MESTRE_LOCAL_MCP_TOKEN` |

## Configuração desta máquina

| Item | Caminho |
|---|---|
| Registro `mestre_do_pc` do Claude Code (usuário `jeanc`) | `C:\Users\jeanc\.claude.json` → `C:\Users\jeanc\Programas\Mestre-do-PC` |
| Launcher na porta 7777 e tarefas agendadas `MestreDoPC_*` | `C:\Users\Jean\Copilot\Code\Projects\Mestre-do-PC` |

As duas cópias são mantidas de propósito. A lista de ferramentas vem do catálogo em `jeanc` e a execução é validada pelo catálogo em `Jean`. Em 11/12/2026, a cópia em `jeanc` publicava 832 ferramentas, com 30 operações a mais (NVIDIA e `pull_*`), que falham com `Operação '<id>' não encontrada`. Uma operação nova precisa existir nas duas cópias.

## Links

[mcp-server/README.md](../mcp-server/README.md) · [mcp-clientes/README.md](mcp-clientes/README.md) · [MCP-LOCAL.md](MCP-LOCAL.md) (a parte sobre `mcp_local_db_*` está desatualizada) · [SECURITY.md](SECURITY.md)
