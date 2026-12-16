# Changelog

## [Unreleased]

### feat
- **Pentest azul (defensivo, só leitura)**: operações `azul_navegador_exposicao` (navegador com `--remote-debugging-port`, `--disable-web-security`, `--no-sandbox` e portas 9222/9223/9229 em escuta) e `azul_extensoes_risco` (extensões Chromium pontuadas por permissão), mais o botão **Auditoria de segurança (azul)** no Modo dev da extensão (CSP, HSTS, clickjacking, conteúdo misto, SRI, senha em http, JWT/segredos no storage; só nomes, nunca valores). Nada ativo contra terceiros.
- **Ollama Cloud**: suporte a `OLLAMA_API_KEY` para modelos cloud em `ollama.com/api` com auth header automático. Base URL muda automaticamente quando a key está definida.
- **Opções de geração configuráveis**: `OLLAMA_TEMPERATURE`, `OLLAMA_TOP_P`, `OLLAMA_TOP_K`, `OLLAMA_NUM_PREDICT`, `OLLAMA_SEED`, `OLLAMA_KEEP_ALIVE` via env vars.
- **Modo thinking**: parâmetro `pensar` em `perguntar_ia` ativa raciocínio (`think`) para modelos compatíveis (gpt-oss, deepseek-r1).
- **Metadata de resposta**: respostas da IA agora incluem contagem de tokens e tempo de geração.
- **Tratamento de erros HTTP**: parsing de respostas de erro estruturadas da API (400, 404, 429, 500, 502).
- **Função centralizada `ollamaChat()`**: elimina duplicação de código entre `perguntar_ia` e `analisar_logs_sistema`.
- **`verificar_modelo_ollama`**: detecta modo cloud, exibe tamanho do modelo, mensagens de erro contextuais.

### docs
- Adicionada seção "Docker" ao guia `docs/INSTALACAO-CLIENTE.md` com instruções para rodar Ollama via container (CPU, NVIDIA GPU, AMD GPU e Vulkan).
- Tabelas de env vars atualizadas em `CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `mcp-server/README.md`.

### feat — módulos de diagnóstico e segurança (Mestre do PC)
- **MOD-DIAG**: `summary.failures[]` no `diag_system_checkup` (`{module, commandId, reason}`) — agora se sabe **por que** cada módulo falhou, não só quantos.
- **MOD-SW — parser**: `browser_sw_parse` analisa o dump `chrome://serviceworker-internals` em puro JS (offline, sem PowerShell/CDP), extraindo `state`, `scope`, `script`, `kind` e `Fetch Handler Existence`.
- **MOD-SW — CDP (Sprint 4)**: `browser_sw_inspect`, `browser_sw_diff`, `browser_sw_stop`, `browser_sw_unregister`. Cliente CDP próprio com WebSocket **nativo** do Node (sem dependência nova), host travado em `127.0.0.1` com validação anti-SSRF. O domínio `ServiceWorker` exige sessão de target (`Target.attachToTarget`). E2E validado contra Edge 159 real.
- **MOD-SW — inventário**: operação `browser_inventario_extensoes` (launcher) lista extensões Chrome/Edge/Brave com nome localizado (resolve `_locales`), versão e manifest_version. Somente leitura.
- **MOD-VT (hash-first)**: tools `vt_health` e `vt_hash_checkup` — SHA-256 **local** + `vt file <hash>` (o arquivo nunca é transmitido). Cache 24 h em `v10/data/vt-cache/` + rate limit 4/min (cota gratuita). `scripts/install-prereqs.ps1` instala o vt-cli pinado (v1.3.1 + SHA256). Credencial `VTCLI_APIKEY` em `.env.local`.
- **MOD-VT — extras**: `vt_cache_status` (cache válido/expirado/corrompido + economia de cota) e módulo opt-in `threat` no `diag_system_checkup` (4º módulo, exige `paths`).
- **`install-prereqs.ps1` verificável**: `-VerificarArtefato` baixa o pacote com `winget download` e compara o SHA256 do ZIP (validado ao vivo: confere com o pin), `-VerificarBinario` confere o SHA256 do `vt.exe` instalado contra um pin de proveniência verificada. Divergência do binário falha o script.
- **MOD-VT — ledger de cota**: `createQuotaLedger` persiste o consumo diário em `v10/data/vt-quota.json`, reseta à meia-noite UTC e bloqueia a chamada de rede ao atingir 500/dia; exposto em `summary.quotaToday`, `vt_health` e `vt_cache_status`.
- **MOD-VT — camada 2 gated**: `vt_scan_upload` com dry-run por padrão e upload só mediante dupla confirmação explícita.
- **MOD-VT — evidências no Obsidian**: `vt_evidence` (gera Markdown puro) e `vt_evidence_write` (grava em `Mestre/Evidencias-VT/`), fechando o fluxo `checkup → evidência → sync_obsidian → search_obsidian`.
- **MOD-WIFI Camada A**: 6 operações `netsh wlan` (interfaces/drivers/networks/profiles/report + `key_clear` com SSID validado e **senha mascarada**).
- **MOD-WIFI Camada B (leitura)**: `wifi_labhost_list` e `wifi_labhost_status` — cadastro `wifi/lab-hosts.json` validado (IP privado/loopback ou hostname interno; FQDN externo só com `allowPublicDns`) e no máximo **um** probe TCP, sem SSH e sem comando remoto. Monitor mode/recon seguem bloqueados.
- **Gate genérico `scope_validate`**: valida escopo/RoE (inline ou `scopePath` .json), janela temporal e allowlist de ações. Exemplos base: `wifi/scope/example-lab.json` e `wifi/lab-hosts.json`.

### security
- **Dependabot**: `npm audit` **zerado em todos os projetos** (raiz, mcp-server, v10, browser-extension, wifi-web). O `desktop-commander` subiu para `0.3.5`, permitindo o override `zod@4.6.7` — o risco antes aceito foi eliminado. Novos overrides: `archiver@8`, `glob@14.0.7`, `readdir-glob@4`, `uuid@11.1.1`.
- **Dependabot (histórico)**: primeira rodada zerou as vulnerabilidades **críticas**. Overrides de dependência: `cross-spawn@7.1.1` (command injection no Windows), `ws@8.23.1`, `tar@8.0.2`, `node-forge@1.4.4`, `vite@6.4.6` (skill wifi). Raiz/mcp-server/browser-ext/wifi-web ficaram com **0**; v10 ficou sem críticas. Risco aceito documentado em `docs/SECURITY.md` (`zod@3` via desktop-commander).

### fix
- **Whitelist**: operações parametrizadas (`pattern`+`params`) movidas de `operations[]` para `templates[]` — em `operations[]` o `resolve(body.id)` não validava os params (regex nunca rodava). Agora `vt_file_lookup` rejeita hash hostil.
- **BOM UTF-8** em 3 scripts `watchdog*.ps1` (invariante `ps1-encoding`).

### docs — módulos
- Novo `docs/VT-CLI.md` (instalação pinada, camadas hash-first vs upload, cota/cache, supply chain).
- `docs/SECURITY.md`: seções MOD-VT e estado do audit de dependências.
- `README.md`: seção "Módulos de Diagnóstico e Segurança" (MOD-DIAG/SW/VT/WIFI).

## 10.0.0 - Base inicial

- Base limpa da interface V10.
- Servidor MCP e integração opcional com Ollama.
- Exclusão de versões legadas e arquivos de desenvolvimento.
- Restrição do launcher aos comandos cadastrados em `allowed-operations.json`.
