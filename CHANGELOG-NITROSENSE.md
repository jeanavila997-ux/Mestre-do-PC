# Changelog — Integração Acer NitroSense + Sensores de Hardware

**Data:** 2026-12-30 · **Máquina:** Acer Nitro (NitroSense V31 `3.1.3056.0`) · **Escopo:** MCP, launcher, painel web e chat/voz.

Segue o padrão do `CHANGELOG-OLLAMA-WHISPER.md`. A doc técnica completa está em `docs/nitrosense-integracao.md`.

## ✅ Implementado

### 1. Núcleo NitroSense (novo)

- **`mcp-server/tools/nitrosense.js`** (ESM, sem dependência nova):
  - Constantes verificadas na máquina: AUMID `AcerIncorporated.NitroSenseV31_48frkmn4z8aw4!App`, PFN/PFM, ProductID `9PB76B51CG27`, link da Store.
  - Varredura do `ClipSVC\Archive\Apps` com parser dos XML CLiP (ProductID, PFM, `<AssociatedPFNs>`, Binding, LicenseInfo, datas, `LicenseID`, assinatura/SPLicense).
  - Classificação que diferencia o NitroSense de apps irmãos Acer (ex.: Purified Voice) que compartilham o hash de publisher `48frkmn4z8aw4`.
  - Diagnóstico com pacote/processo Appx (PowerShell fixo via `psQueue`), serviço ClipSVC, coerência de relógio e avisos/notas separados.
  - Backup dos XMLs com manifesto SHA-256 em `mcp-server/private/nitrosense-licencas/`.
  - **Preparação** (não execução) de restore: valida XML/assinatura, confere hash do manifesto e gera `.ps1` elevado com confirmação `RESTAURAR`, depósito em `ClipSVC\Install\Migration` e `ClipUp.exe -p -s -o` somente com `-ExecutarClipUp`.

### 2. Sensores de hardware (novo)

- **`mcp-server/tools/pc-sensores.js`**: leitura WMI fixa do LibreHardwareMonitor (`root/LibreHardwareMonitor`), OpenHardwareMonitor e zona térmica ACPI + carga da CPU; filtro de tipos em JS; agrupamento temperatura/fan/carga/energia e orientação quando o LHM não está presente. **Somente leitura** (não escreve na EC e não controla ventoinhas).

### 3. MCP Server (`mcp-server/index.js`)

- 4 tools próprias em `EXTRA_TOOLS` + handlers com auditoria:
  - `nitrosense_status` (read-only)
  - `nitrosense_backup_licenca`
  - `nitrosense_restaurar_licenca` (preparação; `destructiveHint: true`)
  - `pc_sensores` (read-only)
- `nitrosense_abrir` **não** é tool extra: vem automaticamente da whitelist.

### 4. Whitelist do launcher (`v10/allowed-operations.json`)

- Nova operação fixa **`nitrosense_abrir`** (categoria `Sistema`, `destructive: false`, sem parâmetros): detecta o pacote, lê o Application Id do manifesto (fallback para o AUMID conhecido) e abre via `shell:AppsFolder`. Se não instalado, imprime o link da Store.

### 5. API HTTP + painel web

- **`v10/hardware-routes.js`** (novo) montado em **`v10/launcher.js`** antes do catch-all `/api`:
  - `GET /api/hardware/sensores`
  - `GET /api/nitrosense/status`
  - `POST /api/nitrosense/backup`
- **`v10/index.html`**: novo `#hardwarePanel` (Início + Comandos) com cards de Temperatura, Ventoinha, CPU e NitroSense, detalhes e botões **Abrir NitroSense**, **Backup licença** e **Atualizar**. Script IIFE próprio com polling em cadeia (8/20 s sensores; 45/120 s NitroSense), sem mexer no escopo do script principal.

### 6. Chat / voz (`v10/chat-integrado/chat-integrado.js`)

- `isNitroSenseOpenRequest()` (verbo de ação + NitroSense) e `runNitroSenseOpenIntent()` (executa `/run {id:"nitrosense_abrir"}` com status no chat).
- Branch no `sendMessage()` e auto-envio por voz (Whisper e Web Speech) quando a transcrição é o comando de abrir.

### 7. Segurança

- `.gitignore`: `mcp-server/private/` (licenças machine-bound e scripts gerados nunca versionam).
- Nenhum input do usuário é interpolado em PowerShell; scripts PS são constantes.
- Restore com ClipUp não roda pelo MCP/painel: só via script revisado e elevado, com confirmação.
- Rotas HTTP com `isAuthorized`; validado `200` com sessão do browser e `403` sem token.

## 🧪 Testes

- **Novo:** `mcp-server/test/nitrosense.test.js` (12 testes): parser dos dois schemas reais, classificação de app irmão, varredura, relógio, diagnóstico com fila injetada, backup/manifesto, restore-prep (BOM + ClipUp), sensores e contrato da whitelist.
- Suítes existentes que cobrem o impacto: `whitelist-enforcement`, `v11-1-novos-tools`, `install-tools-menu`, `admin-ops`, `browser-devtools-ops`, `project-smoke`, `painel-abas`, `chat-integrado-utils`, `chat-actions`, `wasmtools-ui`, `personas-ui`, `obsidian-mcp`, `ollama-config`, `chat-permissions`, `security`, `operon-mcp` — **todas verdes** na passagem local.
- `node scripts/validate.mjs --depth=quick` → 23/23.
- Smoke MCP stdio: `tools/list` com 870 tools e chamadas reais às tools.
- Verificação viva no launcher `:7777`: sensores ACPI ~71 °C/CPU ~26%, status NitroSense `ok` (2 licenças + 2 apps irmãos; ClipSVC `Stopped/Manual` normal), backup de 2 XMLs, `/classify` permitindo `nitrosense_abrir`, e rota do browser com sessão.

## ⚠️ Notas de operação

- O launcher teve que ser **reiniciado** para carregar `launcher.js`/`hardware-routes.js`/`allowed-operations.json` novos (o processo anterior era de 13:47). O watchdog pode reiniciá-lo sozinho.
- No browser, use **Ctrl+F5** (o service worker pode servir o `index.html` antigo).
- Temperatura/fan de GPU e RPM reais dependem do **LibreHardwareMonitor como administrador** (WMI `root/LibreHardwareMonitor`); sem ele o painel usa ACPI + carga da CPU.
- O backup de licença só é útil na **mesma máquina** (`Binding_Type=Machine`). Em hardware novo, reinstale o NitroSense e ative online.
- Não use ferramenta de fan control (NBFC etc.) com o NitroSense aberto (conflito de curva/EC).
