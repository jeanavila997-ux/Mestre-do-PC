# AMF — Agente Model File v4 (Mestre do PC)

Estrutura em camadas: **comportamento** no Modelfile, **procedimento** nas skills,
**enforcement** no guard + launcher, **memória** no app + MEMORY.md.

| Camada | Arquivo | Papel |
|---|---|---|
| Comportamento | [`Modelfile`](Modelfile) | SYSTEM único: honestidade, ferramentas do launcher, orçamento de contexto |
| Procedimento | `skills/01..07/SKILL.md` | TDD, análise em 3 camadas, deny-by-default, tendências, skills, memória, navegador |
| Enforcement | [`agent.guard.json`](agent.guard.json) | Perfis diag/act, confirmações por tool, deny de destrutivos, arquivos-coroa |
| Canais de browser | [`../mcp/diag.mcp.json`](../mcp/diag.mcp.json) e [`../mcp/act.mcp.json`](../mcp/act.mcp.json) | `chrome-devtools-mcp@1.15.0` (pin verificado em 07/12/2026), somente-leitura vs. automação |
| Memória | [`memory/MEMORY.md`](memory/MEMORY.md) | template; fonte preferida é a Memória do app (chat-user) |

## Construir o modelo

```bash
"C:\Users\jeanc\AppData\Local\Programs\Ollama\ollama.exe" create jeanavila997/agente-model-file -f agent/Modelfile
# verificação:
curl -s http://127.0.0.1:11434/api/show -d '{"model":"jeanavila997/agente-model-file"}' | jq -r .system | head -5
```

## Mapeamento para a realidade do app (difere da proposta AMF v4 original)

- **Whitelist em vez de MCP livre**: as ferramentas do agente são as 486 operações
  (`GET /operations` → `POST /run`), com confirmação humana no chat — o guard
  complementa com deny/auditoria quando o canal de browser estiver ligado.
- **Browser**: dois canais — a extensão do Mestre + bridge CDP (já instalada) e o
  `chrome-devtools-mcp` (diag/act, arquivos prontos, ligados apenas sob demanda).
- **Memória**: a Memória do app (injetada pelo launcher) tem prioridade sobre o
  MEMORY.md; o template vive aqui para contexto de arquivo.
- **`launch.json` do rascunho**: não existe no app — o equivalente real é o ambiente
  persistido por `scripts/ativar-atualizar-tudo.ps1`:
  `OLLAMA_MODEL_PROFILE=dialogue`, `OLLAMA_MODEL=minimax-m3:cloud` (chat + /npp),
  `OLLAMA_KEEP_ALIVE=10m`, `OLLAMA_NUM_CTX=8192`.
