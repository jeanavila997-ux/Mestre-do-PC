# Integração Acer NitroSense + Sensores de Hardware no Mestre do PC

**Data:** 30/12/2026 · **Máquina alvo:** Acer Nitro (NitroSense V31) · **Estado:** backend MCP/whitelist, API HTTP, painel web ao vivo e intenção de voz/chat **concluídos e verificados** no launcher `:7777`.

Esta doc descreve a implementação **real** (que diverge do rascunho inicial em CommonJS com PowerShell direto no MCP). A arquitetura do repositório (ver `AGENTS.md` e `docs/CLAUDE.md`) não permite que o `mcp-server` dispare ações de comando diretamente: diagnósticos somente-leitura entram como ferramentas próprias em `mcp-server/tools/` + `EXTRA_TOOLS`, e ações passam pela whitelist do launcher.

---

## 1. O que foi entregue

| Peça | Arquivo | Tipo |
|---|---|---|
| Núcleo NitroSense (licença, AUMID, backup, restore-prep) | `mcp-server/tools/nitrosense.js` | helper ESM |
| Sensores de hardware (LHM/OHM/ACPI) | `mcp-server/tools/pc-sensores.js` | helper ESM |
| Registro das tools + handlers | `mcp-server/index.js` (`EXTRA_TOOLS`) | MCP stdio |
| Ação de abrir o app | `v10/allowed-operations.json` → `nitrosense_abrir` | whitelist do launcher |
| Testes unitários + contrato | `mcp-server/test/nitrosense.test.js` | `node --test` |
| Ignorar licenças locais | `.gitignore` → `mcp-server/private/` | segurança |
| Rota HTTP para o painel | `v10/hardware-routes.js` + mount em `v10/launcher.js` | API do launcher |
| Painel ao vivo + botões no SPA | `v10/index.html` (`#hardwarePanel` + `<script>` próprio) | UI |
| Intenção de voz/chat | `v10/chat-integrado/chat-integrado.js` | chat |

### Ferramentas MCP publicadas

| Tool | Origem | Leitura/Ação | O que faz |
|---|---|---|---|
| `nitrosense_status` | `EXTRA_TOOLS` | somente leitura | Pacote Appx, versão, AUMID, processo, licenças CLiP, ClipSVC, relógio, avisos |
| `nitrosense_backup_licenca` | `EXTRA_TOOLS` | cópia de arquivos | Copia XMLs NitroSense do ClipSVC para `mcp-server/private/...` com manifesto SHA-256 |
| `nitrosense_restaurar_licenca` | `EXTRA_TOOLS` | prepara script (não executa) | Valida XML/hash e gera `.ps1` elevado revisável |
| `pc_sensores` | `EXTRA_TOOLS` | somente leitura | Temperatura/fan/carga/energia via WMI LHM/OHM + ACPI |
| `nitrosense_abrir` | **whitelist** (`allowed-operations.json`) | ação de usuário | Abre o NitroSense pelo AUMID real (detecta AppId no manifesto) |

> `nitrosense_abrir` aparece automaticamente como tool MCP porque o registry deriva o catálogo da whitelist (`buildMcpToolSchemas`). Não há entrada duplicada em `EXTRA_TOOLS` (existe teste anti-duplicação para as tools gerenciadas pelo MCP).

---

## 2. Descobertas reais na máquina (que corrigem o plano)

Coletado com PowerShell somente-leitura em 30/12/2026:

- **Pacote:** `AcerIncorporated.NitroSenseV31_3.1.3056.0_x64__48frkmn4z8aw4`
- **AUMID:** `AcerIncorporated.NitroSenseV31_48frkmn4z8aw4!App` (Application Id do manifesto = `App`, executável `Win32\NitroSense.exe`).
- **ClipSVC:** serviço `Stopped` / `Manual` (início por gatilho RPC no host `svchost -k wsappx`). **Parado não é defeito** — o diagnóstico emite uma *nota*, não um aviso.
- **Quatro XMLs** em `C:\ProgramData\Microsoft\Windows\ClipSVC\Archive\Apps`, mas apenas **dois são do NitroSense**:
  - Licença **Full / Offline / OEM / Machine**: `6b9ed286-….xml`, com `<ProductID>9PB76B51CG27</ProductID>` e `<PFM>acerincorporated.nitrosensev31_48frkmn4z8aw4</PFM>`, emitida em 2026-04-24.
  - **Lease / Offline / OEM / Machine**: `4e95cbaf-….xml`, **sem** `<PFM>` e **sem** `<ProductID>`; a identidade vem de `<AssociatedPFNs>AcerIncorporated.NitroSenseV31_48frkmn4z8aw4</AssociatedPFNs>`.
  - Os outros dois (`44f0097d…`, `ca1700ea…`) são do **Acer Purified Voice Console** (`acerincorporated.acerpurifiedvoiceconsoler_…`), que compartilha o mesmo hash de publisher `48frkmn4z8aw4`.

Por isso o match **não pode** usar só o hash `48frkmn4z8aw4`: ele casaria apps irmãos. O classificador (`classificarLicenca`) aceita NitroSense por `<PFM>`, por `<AssociatedPFNs>` ou por ProductID, e rotula os demais apps Acer como `app-irmao-acer` (relacionados, não licenças do NitroSense).

### Sobre o `ClipUp.exe -p`

O binário existe (`C:\Windows\System32\ClipUp.exe`, assinado pela Microsoft). A tarefa agendada do Windows `\Microsoft\Windows\Clip\License Validation` executa:

```
%SystemRoot%\system32\ClipUp.exe -p -s -o
```

Ou seja, `-p` é um switch real do próprio Windows. Ainda assim, o fluxo de depósito manual em `ClipSVC\Install\Migration` **não é documentado pela Microsoft** e só faz sentido na mesma máquina (licença `Binding_Type="Machine"`). Por isso o MCP **não roda** ClipUp: ele apenas gera um script elevado, com confirmação digitando `RESTAURAR`, que copia o XML para `Install\Migration` e só executa o ClipUp quando o usuário passa `-ExecutarClipUp`.

---

## 3. Segurança e limites

1. **Nunca versione** `mcp-server/private/` (XMLs com hash de hardware e scripts gerados). A regra está no `.gitignore`.
2. **Não edite o XML:** `DigestValue` (RSA-SHA256), o `SPLicenseBlock` binário e o binding de hardware invalidam qualquer alteração.
3. **Backup/restauração só na mesma máquina.** Em hardware novo, instale o NitroSense (Store ID `9PB76B51CG27`) e ative online.
4. **Sem PowerShell com input do usuário:** os scripts do `nitrosense.js`/`pc-sensores.js` são constantes; filtros (ex.: tipos de sensor) acontecem em JS. A ação `nitrosense_abrir` é um comando fixo de whitelist, sem parâmetros.
5. **Admin só para restore/ClipUp e para o LHM.** `status`, `backup`, `sensores` (via ACPI/WMI comum) e `abrir` rodam como usuário normal.
6. **Sensores:** leitura apenas. O NitroSense não tem API; temperatura/fan reais vêm do LibreHardwareMonitor/OpenHardwareMonitor. **Não** use ferramenta de fan control (NBFC etc.) com o NitroSense aberto — conflito de curva/EC.
7. `Get-AppxPackage` é por usuário. Se o MCP/launcher rodar como outro contexto (serviço), use `-AllUsers` (exige admin) — hoje o launcher roda como usuário (tarefa Limited).

---

## 4. Como testar

### Teste automatizado (não usa a licença real)

```powershell
cd C:\Users\Jeanc\Mestre-do-PC\mcp-server
node --test test/nitrosense.test.js
```

Cobre: parser dos dois schemas (PFM e AssociatedPFNs), classificação de app irmão, varredura, relógio, diagnóstico com fila injetada, backup + manifesto, restore-prep (BOM + ClipUp), sensores (filtro/grupos/falha) e contrato da whitelist.

### Smoke MCP via stdio

O catálogo sobe em `tools/list`; chamar `nitrosense_status`, `pc_sensores` e `nitrosense_backup_licenca` não precisa do launcher (são ferramentas locais). `nitrosense_abrir` precisa do launcher em `127.0.0.1:7777` e do token do cliente `mcp`.

### Teste manual do abrir (pelo launcher)

Com o launcher no ar:

```powershell
Invoke-RestMethod http://127.0.0.1:7777/ping
# pelo fluxo do MCP/painel, ou diretamente no registry via /run com header mcp + token
```

Ou, sem launcher, validar o comando no PowerShell (usuário):

```powershell
$p = Get-AppxPackage -Name '*NitroSense*' | Select-Object -First 1
$aumid = $p.PackageFamilyName + '!App'
Start-Process ('shell:AppsFolder\' + $aumid)
```

### Sensores

- Sem nada instalado: a tool já retorna a zona térmica ACPI quando o firmware expõe (neste Nitro retornou ~71 °C e carga de CPU).
- Para GPU/fans: instalar o **LibreHardwareMonitor**, rodar **como administrador**, manter o WMI ativo; a tool passa a ler `root/LibreHardwareMonitor`.

---

## 5. Formato do diagnóstico (`nitrosense_status`)

Campos principais do JSON:

- `estado`: `ok` | `atencao` (avisos; notas não degradam).
- `app`: `instalado`, `versao`, `packageFullName`, `aumid`, `appIds`, `emExecucao`, `processos`.
- `clipSvc`: `status`, `startType`, `isAdmin` (ou `erro`).
- `licencas[]`: `licenseId`, `productId`, `pfm`, `associatedPfns`, `bindingType`, `licenseType/Usage/Category`, `issuedDate`, `policyAt`, `temAssinatura`, `sha256`.
- `licencasRelacionadas[]`: apps Acer irmãos (ex.: Purified Voice) ignorados como NitroSense.
- `relogio`: `{ maisRecente, desvioMin, futuro }`.
- `avisos[]` e `notas[]` separados.

O backup grava `nitrosense-backup-manifest.json` com hash SHA-256 de origem e cópia.

---

## 6. Histórico de decisão (por que não seguiu o plano colado)

O rascunho original propunha `mcp-server/nitrosense-control.js` em CommonJS com `execFile('powershell.exe')` direto e 4 cases no `index.js`. Neste clone:

- `mcp-server/package.json` tem `"type": "module"` → o módulo foi escrito em **ESM**.
- O `audio-transcriber.js` **não é tool MCP**: ele é importado por `v10/chat-integrado/api-routes.js` (`/api/voice/transcribe`). O padrão de ferramenta própria de diagnóstico é `tools/*.js` + `EXTRA_TOOLS` (ex.: `diag_system_checkup`, `pc_sensores`).
- Ações de comando do Windows são da **whitelist** (`allowed-operations.json` + `operation-registry.js`), com teste de contrato. `nitrosense_abrir` entrou lá (comando fixo, sem parâmetros), e não como PowerShell solto no MCP.
- O restore com `clipup` é privilegiado e não documentado: virou **geração de script** e não execução automática.

---

## 7. API HTTP para o painel (`v10/hardware-routes.js`)

Montada em `launcher.js` **antes** do catch-all `/api/*` do `chat-integrado/api-routes.js` (que responde 404 a qualquer `/api` desconhecida). Todas as rotas passam por `isAuthorized` (browser: `X-Mestre-Client: v10-web` + `X-Mestre-Session` injetado; MCP/extensão: seus tokens).

| Método + rota | Função | Retorno |
|---|---|---|
| `GET /api/hardware/sensores` | `coletarSensores()` | `{ disponivel, motor, resumo, grupos, sensores, orientacao, avisos }`; `?all=1` inclui todos os tipos |
| `GET /api/nitrosense/status` | `nitrosenseDiagnostico()` | mesmo JSON da tool MCP `nitrosense_status` |
| `POST /api/nitrosense/backup` | `backupLicencas({destino})` | `{ ok, quantidade, destino, manifesto, ... }` (409 se não houver licença) |

A ação de **abrir** o app não tem rota própria: o painel e o chat usam `POST /run` com `{ id: "nitrosense_abrir", confirmado: true }`, preservando auditoria, limite de jobs e validação do launcher.

## 8. Painel web ao vivo (`v10/index.html`)

- Novo `<section id="hardwarePanel" data-aba="inicio comandos">` logo abaixo da barra de status (`#serverStatus`), visível na **Início** e em **Comandos**.
- Quatro cards no estilo `.metric-card`: **Temperatura** (máx. do grupo), **Ventoinha** (RPM principal), **Carga CPU** (com barra) e **NitroSense** (versão + estado + nº de licenças).
- Linha de detalhes com até 5 temperaturas, 4 ventoinhas, orientação (instalar LHM) e avisos.
- Botões: **🎮 Abrir NitroSense** (`nitroAbrir()` → `/run` por id + poll de job), **💾 Backup licença** (`nitroBackup()` → `/api/nitrosense/backup`) e **↻ Atualizar** (`hwRefresh()`).
- O JS vive em um `<script>` IIFE separado (não mexe no escopo único do script principal), expondo só `window.nitroAbrir/nitroBackup/hwRefresh` para os `onclick`. Poll em cadeia de `setTimeout` (sensores 8 s visível / 20 s oculto; NitroSense 45 s / 120 s), no mesmo padrão do `runDashboardCycle`. Se a rota nova não existir (launcher antigo), o painel mostra aviso para reiniciar o launcher.

## 9. Intenção de voz/chat (`chat-integrado.js`)

- `isNitroSenseOpenRequest(texto)`: exige `nitro sense`/`nitrosense` **e** verbo de ação (abrir/iniciar/rodar/executar/lançar/start/open), para não disparar em perguntas.
- Branch em `sendMessage()` (ao lado dos interceptadores de instalar modelo e Canva): mostra o balão do usuário e chama `runNitroSenseOpenIntent()`, que faz `/run {id:"nitrosense_abrir"}` + poll e renderiza o resultado com `setRunStatusMessage` (mesmo visual de execução de comando do chat).
- Voz: após a transcrição (Whisper em `/api/voice/transcribe` ou Web Speech no `onend`), se o texto casar com a intenção, o envio é automático; caso contrário, o texto só vai para o input (comportamento original).

## 10. Verificação ao vivo (30/12/2026)

- `node --test test/nitrosense.test.js` → 12/12.
- Suítes de contrato/UI/chat/segurança/obsidian → 43 + 24 + 34 testes, todos verdes; `node scripts/validate.mjs --depth=quick` → 23/23.
- Smoke MCP stdio: `tools/list` (870 tools) contém as 5 tools; `nitrosense_status`, `pc_sensores` e `nitrosense_backup_licenca` executadas com dados reais.
- Launcher reiniciado com o código novo:
  - `GET /api/hardware/sensores` → ACPI, **71,1 °C**, CPU ~26%.
  - `GET /api/nitrosense/status` → `estado=ok`, `3.1.3056.0`, AUMID confere, 2 licenças NitroSense + 2 apps irmãos, ClipSVC `Stopped/Manual` (nota, não aviso).
  - `POST /api/nitrosense/backup` → 2 XMLs copiados para `mcp-server/private/nitrosense-licencas` com manifesto.
  - `POST /classify {id:"nitrosense_abrir"}` → `allowed:true, destructive:false`.
  - Caminho do browser: token de sessão injetado com headers de navegação; rotas `200` com `X-Mestre-Session` e `403` sem ele.

> Para ver o painel: com o launcher em `127.0.0.1:7777`, dê **Ctrl+F5** no navegador (o `index.html` é servido sem build; o service worker pode servir versão antiga — se necessário, atualize pelo menos uma vez com o DevTools aberto). Sensores de GPU/ventoinha reais dependem do LibreHardwareMonitor como administrador; sem ele o painel usa a zona térmica ACPI + carga da CPU.
