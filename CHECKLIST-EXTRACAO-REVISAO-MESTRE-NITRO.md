# Checklist — Extração e revisão do Mestre do PC no NITRO (sem instalar)

**Data:** 26/12/2026 · **PC:** NITRO · **Estado:** ZIP baixado, nada extraído, nada instalado, nenhum script rodado.
**Arquivo:** `C:\Users\Jeanc\Mestre-do-PC\Mestre-do-PC-main.zip` — 26.712.339 bytes, branch `main` do GitHub `jeanavila997-ux/Mestre-do-PC`.
**Destino final do código:** `C:\Users\Jeanc\Mestre-do-PC` (curto, sem espaço, dentro do perfil do usuário).

> Regra deste checklist: extrair e revisar **não** é instalar. Nenhum `.bat`, `.ps1`, `npm install` ou `pip install` roda nesta etapa.

## Fase 0 — Antes de extrair
- [ ] Confirmar que a pasta `C:\Users\Jeanc\Mestre-do-PC` só tem o ZIP (e este checklist).
- [ ] Registrar o SHA256 do ZIP (PowerShell, somente leitura): `Get-FileHash "C:\Users\Jeanc\Mestre-do-PC\Mestre-do-PC-main.zip" -Algorithm SHA256`
- [ ] Passar o Defender no ZIP: botão direito → “Verificar com o Microsoft Defender” (ou Segurança do Windows → verificação personalizada na pasta).
- [ ] Confirmar espaço livre no C: — código ~76 MB, mas `node_modules` + modelos passam fácil de alguns GB depois.
- [ ] Não abrir `INSTALAR.bat`, `install.ps1`, `Iniciar-Mestre.bat` nem `MestreDoPC-Launcher.ps1` “só para ver” clicando duas vezes. Revisão é abrir como texto (Bloco de Notas / VS Code), nunca executar.

## Fase 1 — Extração sem aninhar
- [ ] Extrair para uma pasta temporária, ex.: `C:\Users\Jeanc\Mestre-do-PC\_extraido`.
- [ ] Dentro dela vai existir **uma** pasta `Mestre-do-PC-main`. Mover o **conteúdo** dela para `C:\Users\Jeanc\Mestre-do-PC` — o resultado certo é `C:\Users\Jeanc\Mestre-do-PC\package.json`, `...\v10\launcher.js`, `...\browser-extension\manifest.json`.
- [ ] Errado: `C:\Users\Jeanc\Mestre-do-PC\Mestre-do-PC-main\package.json` (pasta aninhada quebra caminho de script e de extensão).
- [ ] Manter o ZIP original na pasta como fonte conferível; apagar só a pasta temporária `_extraido` depois de conferir.
- [ ] Conferir contagem aproximada: ~4.576 arquivos no código da main analisada. Diferença grande = extração incompleta ou ZIP de outra branch.

## Fase 2 — Revisão somente leitura (abrir como texto)
- [ ] `package.json` da raiz: versão 11.2.3, Node `>=22.13.0`, e atenção ao `postinstall` — ele roda `npm install` do `mcp-server` sozinho. Por isso **`npm install` na raiz é instalação**, não revisão.
- [ ] `mcp-server\package.json` e `v10\package.json`: listar dependências e scripts antes de qualquer install.
- [ ] `requirements.txt`: Python 3.12, faster-whisper/sounddevice/soundfile/numpy e Kokoro TTS. `pip install` também é instalação — fica para depois, em venv.
- [ ] `scripts\Register-MestreTask.ps1`: conferir o `RunLevel`. O desenho seguro é **Limited** (launcher como usuário comum, UAC só por operação). Se estiver **Highest**, parar e decidir antes de instalar — o commit mais recente da main mexe justamente nisso, e a doc `docs\LAUNCHER-SEM-ADMIN.md` descreve o modo Limited.
- [ ] `v10\allowed-operations.json`: quantas operações destrutivas estão habilitadas e quais pedem aprovação.
- [ ] Procurar `.env` real na árvore extraída. Só pode existir exemplo sem valores; chave real vai para o cofre, uma por serviço, nunca no chat nem no repositório.
- [ ] `browser-extension\manifest.json`: permissões pedidas e versão. A extensão só é carregada no Chrome depois, apontando para `C:\Users\Jeanc\Mestre-do-PC\browser-extension`.
- [ ] Painel/launcher: confirmar que escuta só em `127.0.0.1:7777`. Nada de `0.0.0.0`, túnel ou funnel nesta etapa.

## Fase 3 — Portões que já existiam (não pular)
- [ ] Patches P0 ainda em revisão por você — nada aplicado sem seu ok.
- [ ] Triagem do Gitleaks: achados 1–2 falso positivo confirmado, achado 3 aguardando sua conferência no GitHub, depois os de `v10/auditoria-quantum.html`. Não rotacionar nem ignorar sem fechar a triagem.
- [ ] Checklist de 111 testes do Windows 11 continua sendo o portão de qualidade **depois** dos P0, começando por subconjunto crítico em VM com snapshot.
- [ ] Backup da pasta antes da primeira instalação/execução do launcher.

## Fase 4 — Pré-requisitos (só conferir versão, não instalar ainda)
- [ ] Node: `node --version` (precisa ≥ 22.13.0)
- [ ] Git: `git --version`
- [ ] Python: `py --version` (alvo 3.12 para as dependências pinadas)
- [ ] Ollama: presente? Quais modelos já baixados? (VRAM de 4 GB limita modelo pesado — um por vez)
- [ ] PowerShell: versão e política de execução **sem alterar** nesta etapa.

## Decisão no fim da revisão
Só depois das fases 0–4 você escolhe, nesta ordem:
1. Aplicar ou não os patches P0 revisados;
2. Instalar dependências (npm/pip) com log;
3. Registrar a tarefa do launcher em modo Limited;
4. Subir o painel em `127.0.0.1:7777` e validar `/ping` com `admin = False`;
5. Carregar a extensão no Chrome e conferir memórias.

**Parar e me chamar se:** Defender acusar algo, SHA256 mudar entre conferências, existir `.env` com valor real, `RunLevel Highest` sem você ter decidido, ou qualquer script pedir para desativar antivírus/firewall.
