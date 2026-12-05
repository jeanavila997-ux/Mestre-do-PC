# 🧠 Decisor — Fase 1 "decide → age"

> **LEIA-ME DE CONTINUAÇÃO** — escrito para o próximo agente retomar o trabalho
> sem refazer as descobertas. Data: 2026-12-05. Autoria: sessão de análise + benchmark
> com validação empírica na máquina local (RTX 3050 Laptop 4GB).

---

## 1. Objetivo

Substituir/adicionar uma camada de decisão probabilística antes do chat do
Mestre do PC: um modelo pequeno (Tev1) classifica a intenção do usuário e
um segundo modelo (executor) age com as ferramentas permitidas por categoria.

```
usuário
  ├─► memória (JÁ EXISTE: launcher injeta contexto lexical em todo /api/chat)
  ├─► FASE 1: mestre-decisor  (tev1) → /v1/systemone → {category, urgency?} + probabilidades
  └─► FASE 2: mestre-assistente (llama3.2:3b ou qwen3:4b) → /api/chat JSON {tool, args}
        risco = TABELA LOCAL (não é decisão do LLM!) → dangerous dispara UI de aprovação existente
```

## 2. Fatos verificados (não presumir de novo)

| Fato | Como foi verificado |
|---|---|
| `/v1/systemone` existe no Ollama 0.40.21 | POST retorna `model not found` (rota resolve) |
| `tev1:0.8b` (833MB) e `tev1:4b` (4.6GB) na biblioteca oficial (requerem Ollama ≥ 0.35) | ollama.com/library/tev1 + `ollama pull` feito |
| Máquina: RTX 3050 Laptop **4GB VRAM** + Intel UHD (iGPU) | Win32_VideoController / nvidia-smi |
| tev1 foi treinado **só em inglês** (MultiNLI, BoolQ, Banking77…) | notas oficiais da página da biblioteca |
| Critérios/`instructions` em **PT-BR superaram EN** (66% vs 55% no v1) | `benchmarks/tev1-0.8b-v1.json` |
| `PARAMETER keep_alive` **não existe** no Modelfile — é campo de request | doc oficial |
| `noul` não é typo de `bool` — é o nome do tipo na API | doc oficial |
| Decision models: sem tools/streaming; usar apenas via `/v1/systemone` | doc oficial (responde prosa em /api/chat) |
| tev1:4b não cabe em 4GB VRAM → **offload parcial CPU ≈ 2.1s/chamada** | benchmark neste repositório |
| tev1:0.8b fica 100% GPU → **114ms/chamada** | benchmark neste repositório |
| Contexto prático do tev1 ≈ 2.000 tokens; corpo de request ≤ 64KiB; ≤ 64 perguntas/request | notas oficiais |

## 3. Resultados do benchmark (29 frases PT-BR reais do dono)

| Métrica | tev1:0.8b v1 | tev1:0.8b v2 | tev1:4b v2 |
|---|---|---|---|
| category (acurácia) | 66% | 69% | **76%** |
| needs_action | 38% ❌ (descartada) | — | — |
| risk | 76% (+7 FP) | 55% (+9 FP) ❌ | 75% (+2 FP) |
| Guardrail `<0.60 → confirm` | 24% | 28% | **3%** |
| Efetiva (confiantes corretas) | — | 81% | 79% |
| Latência média | 124ms | **114ms** | 2135ms |

Fontes: `benchmarks/tev1-0.8b-v1.json`, `benchmarks/tev1-0.8b-v2.json`, `benchmarks/tev1-4b-v2.json`.
Reproduzir: `node v10/decisor/benchmark.mjs tev1:0.8b` (ou `tev1:4b`).

## 4. Decisões FECHADAS (não reabrir sem evidência nova)

1. **Arquitetura de duas camadas** (decide → age), carregamento **sequencial**:
   decisor com `keep_alive: 0` (descarrega ~1s depois) + executor residente (`keep_alive: 20m`).
2. **`needs_action` foi DESCARTADA** (0.8b: 38% de acurácia). Ferramentas vêm do mapa
   `tools_by_category` do `questions.json`; `conversa`/`none` → sem tools → só resposta.
3. **Risco NÃO é pergunta do LLM** — é propriedade determinística do catálogo local de
   operações (safe/moderate/dangerous). Os FPs do tev1 (7–9) provam que não dá para
   confiar isso a um modelo de 812MB. Mapeamento sugerido:
   - safe: `disk_report`, `get_system_info`, `memory_search`, `memory_write`, `list_processes`
   - moderate: `clean_temp`, `process_kill`, `restart_service`
   - dangerous: `install_software`, `run_command` (→ sempre passa pela UI de aprovação)
4. **Critérios em PT-BR** (venceram o inglês no benchmark; versão EN mantida em
   `questions_english` apenas para referência/histórico).
5. **`needs_memory` é opcional/redundante** — o launcher JÁ injeta memória lexical em
   todo `/api/chat` (v10/launcher.js, `proxyOllamaStream` → `buildMemoryContext`).
6. Model file do decisor: `num_ctx` **não precisa** de 8192 (tev1 opera ~2k tokens;
   docs alertam para estados curtos).

## 5. Pendência única: 0.8b vs 4b

| Cenário | Recomendação |
|---|---|
| Sensível a latência (turno total alvo < 3s) | **tev1:0.8b** (114ms; custo: mais confirmações ~28%) |
| Sensível a atrito de confirmação | tev1:4b (2.1s por decisão por causa do offload CPU) |

**Sugestão do autor: começar com 0.8b** (barato, rápido, iterável) e expor
`MESTRE_DECISOR_MODEL` (seguindo o padrão de `MESTRE_MEMORY_MODEL` em
`.env.example`) para trocar sem tocar no código. Reavaliar com o benchmark
após a implementação, com frases reais capturadas do chat.

O modelo do executor ainda NÃO está definido: `llama3.2:3b` já instalado
(mais leve); `qwen3:4b` (~2.5GB, melhor JSON/tool-call) não foi baixado.

> **NOTA (2026-12-05):** `tev1:4b` foi **removido do disco local** para liberar
> espaço (4.6GB — pesado para a RTX 3050 4GB). O padrão do projeto passou a ser
> **só `tev1:0.8b`** (833MB, 100% GPU, 114ms — ver benchmark). Para reavaliar o
> 4b no futuro: `ollama pull tev1:4b` e rodar `node v10/decisor/benchmark.mjs tev1:4b`

## 6. Checklist de implementação (para o próximo agente)

Ordem sugerida — cada passo é testável isoladamente:

1. [ ] **`v10/decisor/decisor.js`** — client de `/v1/systemone`:
       `decide(state, questions)` com `keep_alive: 0`, timeout (`MESTRE_DECISOR_TIMEOUT_MS`, default 5000),
       validar `answers.category` ∈ map e `category.probabilities[choice] ≥ 0.60`
       senão devolver `{needsConfirm: true, reason}`.
2. [ ] **Tabela de risco local** — `riscoPorTool` (map do item 3 acima) OU ler de
       `v10/allowed-operations.json` se já houver classificação lá (VERIFICAR ANTES — 343KB).
3. [ ] **Integração no `v10/launcher.js`** — dentro de `proxyOllamaStream`, rota `/api/chat`:
       - ANTES do `buildMemoryContext`, chamar `decide()` com a última mensagem do usuário;
       - `category ∈ {conversa, none}` → seguir para o executor sem tools;
       - senão injetar no prompt do executor o bloco JSON do doc original
         (`decisao + tools permitidas + memoria + mensagem`) — o executor
         responde `{tool, args}` com `format: "json"`;
       - `risk == dangerous` da FERRAMENTA ESCOLHIDA → responder com
         `{tool: "confirm", args: {question}}` e usar o sistema de aprovações existente
         (`aprovacoes-ui`, `operation-routes.js`);
       - executar a tool via endpoints existentes (operation-routes / ps-job) e
         devolver o resultado como próxima mensagem.
4. [ ] **Modelfiles** (só se for criar alias com SYSTEM; o decisor usa tev1 cru no systemone):
       - `Modelfile.decisor`: `FROM tev1:0.8b`, `PARAMETER num_ctx 2048` (suficiente),
         `TEMPERATURE 0`, `REQUIRES 0.35.0`, `CAPABILITY decision`. **Nada de keep_alive.**
       - `Modelfile.mestre` (executor): `FROM llama3.2:3b` → `num_ctx 4096`,
         `num_predict 384`, `temperature 0.1`, `repeat_penalty 1.0`, `stop </s>` e `stop <|im_end|>`,
         SYSTEM com o catálogo JSON do doc original (ajustado às tools REAIS do Mestre).
5. [ ] **Re-benchmark pós-implementação** (mesmo script, frases reais do log do chat).
6. [ ] **Commit + PR em branch** (padrão do repo: `feat/...`; nunca push direto em main).

## 7. Integração com o que JÁ existe (não duplicar!)

- **Memória**: `v10/memory-manager.js` (SQLite + FTS scoring + `refactorMemories()` IA).
  As tools `memory_search/memory_write` do conceito = API `/memories/*` já existente.
- **Operações**: `v10/operation-registry.js`, `v10/allowed-operations.json`,
  `v10/operation-routes.js`, UI de aprovações — é a fonte da verdade de risco/permissão.
- **Execução PS**: `ps-job.js` + sistema de jobs do launcher.
- **Auth**: rotas exigem `X-Mestre-Client: mcp` + `X-Mestre-Mcp-Token` (`.env.local`).

## 8. Gotchas ambientais

- **VRAM 4GB**: nunca carregar decisor + executor juntos (`keep_alive: 0` no decisor).
- tev1 fora do `/v1/systemone` responde em prosa (sem utilidade) — nunca usar em chat.
- `ollama ps` deve mostrar `100% GPU` para o executor; se houver CPU%, baixe `num_ctx`.
- Benchmarks usam `keep_alive: 5m` para medir sem custo de carga; produção usa 0.
- Node 22+ (repo usa `type: module`); fetch global disponível.
- Git: `main` local está à frente de `origin/main` (commit de memórias não pushado ainda);
  trabalhar em branch, PR padrão.

## 9. Referências rápidas

- Contrato das perguntas: `v10/decisor/questions.json` (v2)
- Benchmarks: `v10/decisor/benchmarks/*.json` — script: `v10/decisor/benchmark.mjs`
- Docs do sistema: `docs/SISTEMA-MEMORIAS.md`, `docs/MEMORIA-COMPLETA-SESSAO.md`
- Página oficial do modelo: https://ollama.com/library/tev1
