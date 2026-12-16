# Documentação de Integração NVIDIA - Mestre do PC

Este documento descreve as operações e integrações NVIDIA disponíveis no Mestre do PC V10/V11.

## 📋 Visão Geral

O Mestre do PC inclui 11 operações whitelisted para gerenciamento e diagnóstico de hardware NVIDIA:

| Operação | Descrição | Categoria |
|----------|-----------|-----------|
| `verificar_driver_nvidia` | Verifica versão e status do driver via `nvidia-smi` | Desempenho |
| `atualizar_driver_nvidia` | Atualiza driver através do Winget | Desempenho |
| `otimizar_config_nvidia` | Otimiza configurações de painel de controle NVIDIA | Desempenho |
| `monitorar_temp_gpu` | Monitora temperatura da GPU em tempo real | Desempenho |
| `listar_gpus_nvidia` | Lista todas as GPUs NVIDIA instaladas | Desempenho |
| `testar_performance_gpu` | Executa benchmarks de performance da GPU | Desempenho |
| `resetar_config_gpu` | Remove cache e configurações NVIDIA para resetar ajustes | Desempenho |
| `instalar_cuda` | Instala toolkit CUDA via Winget | Desempenho |
| `limpar_cache_de_sombras_gpu` | Limpa cache de sombras (DXCache) | Limpeza |
| `desativar_animacoes_do_windows` | Desativa animações Windows (afeta performance GPU indiretamente) | Desempenho |
| `ver_adaptadores_de_rede` | Lista adaptadores (pode incluir GPU NVIDIA) | Rede |

## 🔗 Links Úteis NVIDIA

### 📦 APIs e Serviços (Cards)

| Card | Descrição | URL | Casos de Uso |
|------|-----------|-----|--------------|
| **NVIDIA NIM** | LLM e VLM com tool calling | <https://integrate.api.nvidia.com> | Chat completions, tool calling, model deployment |
| **NVIDIA RAG MCP** | Retrieval-Augmented Generation | - | `generate`, `search`, `get_summary` tools |
| **NVIDIA NIM Speech** | ASR, TTS, NMT | - | `riva_health`, `riva_list_models`, audio operations |
| **NVIDIA cuOpt** | Otimização combinatória | - | VRP, TSP, PDP, roteamento de frotas |
| **NVIDIA cuDF** | DataFrames GPU acelerado | - | Pandas acceleration, ETL, joins, groupby |
| **NVIDIA Nemotron** | Modelos de linguagem open | - | Qwen3.5, phi4, reasoning specialists |

### 🔌 Endpoints NVIDIA NIM

```http
POST /v1/chat/completions
  - Multi-turn chat with tool calling
  - Streaming support
  - Model: meta-llama/Llama-3.1-8B-Instruct

POST /v1/models
  - List available models
  - Get model metadata

POST /v1/responses
  - OpenAI Responses API format

GET /v1/health/ready
  - Readiness probe

GET /v1/metrics
  - Prometheus-compatible metrics
```

### 📚 Documentação Relacionada

- **NIM LLM API Reference**: <https://docs.nvidia.com/nim/large-language-models/reference/api-reference>
- **NIM Quickstart**: <https://docs.nvidia.com/nim/large-language-models/2.0.10/get-started/advanced/get-started-nemotron-3.5-lightning>
- **MCP Integration Guide**: <https://docs.nvidia.com/nim/large-language-models/advanced-use-cases/tool-calling-and-mcp.md>
- **NVIDIA RAG Blueprint**: <https://docs.nvidia.com/rag/latest/mcp.html>
- **NVIDIA cuOpt Python API**: <https://nvidia.github.io/cuOpt/>
- **NVIDIA cuDF Documentation**: <https://nvidia.github.io/cudf/stable/>
- **NVIDIA DOCA & DPU**: <https://docs.nvidia.com/doca/>
- **NVIDIA GPU Computing**: <https://developer.nvidia.com/compute>

### Drivers e Software

- **NVIDIA Driver Download**: https://www.nvidia.com/Download/index.aspx
- **NVIDIA Container Toolkit**: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
- **NVIDIA CUDA Toolkit**: Install via `winget install --ID NVIDIA.CUDA`
- **NVIDIA Control Panel**: `Start-Process $env:LOCALAPPDATA\NVIDIA\NVIDIA Control Panel\nvcplui.exe`

### Modelos Ollama NVIDIA Populares

Modelos disponíveis via Ollama (local):
- `nemotron-3.5-lightning` - 30B MoE, 3B ativos, thinking tools
- `qwen4` - Novo modelo Alibaba, vision, tools, thinking, 1M token window
- `gemma4` - Google, vision, tools, thinking, audio, cloud
- `qwen3.8` - Qwen3.8 27B, vision, tools, thinking (atualizado semana passada)
- `phi4` - Microsoft 14B, reasoning specialist

## 🛠️ Operações Disponíveis

Todas as operações abaixo estão cadastradas em `v10/allowed-operations.json` e exigem validação pelo registry antes da execução.

### Exemplos de Uso via MCP:

```json
// Listar GPUs NVIDIA
{
  "id": "listar_gpus_nvidia"
}

// Verificar driver
{
  "id": "verificar_driver_nvidia"
}

// Otimizar configurações
{
  "id": "otimizar_config_nvidia"
}
```

## ⚠️ Segurança

- Todas as operações NVIDIA são **não destrutivas** (`destructive: false`)
- Nenhuma operação modifica configurações de sistema crítico sem backup
- `resetar_config_gpu` é a única operação `destructive: true` e requer confirmação
- Inputs são sanitizados via `sanitizeToolArgument()` - apenas `[a-zA-Z0-9_. -]`, 1-128 chars
- Todas as ações são auditadas em `logs/audit/`

## 📱 Integração com Interface Web

No painel web (http://127.0.0.1:7777), as operações NVIDIA aparecem na categoria **"Desempenho"** junto com:
- Monitoramento de sistema
- Otimização de disco
- Diagnóstico de rede
- Gestão de processos

Os comandos podem ser acionados via:
1. Interface web `/operations` 
2. MCP protocol (`POST /run` com `X-Mestre-Mcp-Token`)
3. CLI `npm run ia -- "comando NVIDIA"`
4. Atalho `/run-free` (Modo Livre - opt-in)

## 🔄 Rotina de Manutenção Recomendada

1. **Verificar drivers**: `verificar_driver_nvidia`
2. **Limpar cache**: `limpar_cache_de_sombras_gpu`
3. **Otimizar configurações**: `otimizar_config_nvidia`
4. **Monitorar temperatura**: `monitorar_temp_gpu` (durante jogos/workloads)
5. **Atualizar quando necessário**: `atualizar_driver_nvidia`

## 📂 Arquivos Relacionados

- `v10/allowed-operations.json` - Whitelist completa de operações
- `docs/superpowers/specs/2026-11-08-nvidia-dashboard-design.md` - Design do painel NVIDIA
- `mcp-server/tools/system-checkup.js` - Checkup que inclui `nvidia-smi`
- `scripts/turbo-pc.ps1` - Turbo PC com otimizações NVIDIA

---

*Última atualização: Dezembro 2026*
*Projeto: Mestre do PC V10/V11 - https://github.com/jeanavila997-ux/Mestre-do-PC-V10*