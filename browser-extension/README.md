# Extensão do navegador - Mestre do PC V10

Extensão Manifest V3 para integrar o navegador com o **Mestre do PC V10** (launcher local em `http://127.0.0.1:7777`).

## Funcionalidades

- Ver status do Launcher e dos modelos do Ollama.
- Popup: diagnóstico e limpeza **com saída real do job** (não só o id), enviar página para IA,
  infos rápidas (relatório do PC, temperatura, espaço em disco, uptime) e ações de abas
  (memória, fechar sucata/duplicadas, descartar inativas há mais de 30 min com prévia,
  descartar abas do site atual, copiar URLs de todas as abas, fast.com).
- Menu de contexto enxuto: diagnóstico, limpeza, análise de texto selecionado e um submenu
  com as ferramentas + painel de administração.
- Modelo da IA configurável nas opções, alimentado pela lista do `/ollama/tags`.
- **Menu de imagem (v1.9.0):** clique direito sobre uma imagem → "🖼️ Mestre do PC: Imagem" com
  **Extrair texto** (OCR local por tesseract.js, português + inglês), **Traduzir para: português**
  (pelo launcher/Ollama local, nunca por API externa), **Salvar na memória** (texto extraído,
  até 500 caracteres) e **Conversar com a imagem** (abre o chat com o texto extraído; ver a visão
  real depende de um modelo de visão no Ollama, ainda não incluído). A imagem não sai da máquina e
  não há `content_scripts`: a página só é lida pelo menu, via `activeTab`.
- **APIs de IA (LLMs):** nas opções, sessão para adicionar/editar/testar APIs
  compatíveis com OpenAI (OpenAI, Groq, OpenRouter, LM Studio…). A API ativa é usada
  em “Enviar para IA” e “Analisar com IA”; por padrão usa o Ollama do launcher.
- Token da extensão: gerado automaticamente pelo launcher na primeira execução
  (salvo em `v10/data/extension-token.json`) e copiável em **Painel → 🔑 Configurar API**
  pelo card “Extensão do Navegador”. Continua valendo a variável `MESTRE_EXTENSION_TOKEN` como override fixo.
- Configuração segura por token (`MESTRE_EXTENSION_TOKEN` ou token gerado).
- Atalho de instalação unpacked: `pwsh -File browser-extension/INSTALAR-UNPACKED.ps1`.

### 🧰 Ferramentas (v1.6.0)

Ficam no popup (seção **Ferramentas**) e no botão direito (**Mestre do PC: Ferramentas**).
Abrem um painel em janela própria que age na aba onde você clicou.

- 🔎 **Pesquisar:** busca e destaca o termo na página atual (com contagem), busca a seleção,
  pesquisa na web pelo launcher local (`/api/web-search`), abre a busca em Google/DuckDuckGo/
  Bing/Startpage e filtra as abas abertas pelo termo.
- 📝 **Markdown completo:** converte a página em Markdown (títulos, listas, links, tabelas,
  citação e código), com front-matter de origem/data; copiar, baixar `.md` ou pedir resumo à IA local.
- 🧙 **Habilidades:** gera habilidades reutilizáveis a partir do contexto da página — **JSON puro ou Markdown** —
  com **modelo de decisão**: habilidades seguras/úteis o agente salva sozinho (acervo local + Mestre em `/skills`);
  as demais ficam marcadas para sua permissão antes de salvar. Com “Salvar habilidades automaticamente” nas opções,
  o salvamento é direto, sem modelo de decisão.
- 🧠 **Memória:** memória local no **IndexedDB** do navegador, com busca semântica pelo modelo de embeddings
  (padrão `nomic-embed-text` via launcher `/api/embed`; sem ele, busca por palavras). O chat injeta as
  lembranças relevantes e captura fatos ("lembre…", "prefiro…", "me chamo…").
- 🧬 **Consolidação automática (2 modelos independentes):** o modelo de **embeddings** interpreta a memória
  total e agrupa fatos parecidos; o modelo de **resumo/decisão** compacta cada grupo em um fato único,
  sem perder informação. O resultado **responde em arquivos** (relatório `.md` baixável + fato persistido
  no arquivo de memórias do Mestre) e **compacta o peso** da memória. Roda sozinho a cada ~12 fatos
  (configurável nas opções) e sob demanda em 🧠 Memória → 🧬 Consolidar.
- 🎛️ **Agente (capabilities v1.8):** manifesto `browser-agent.local` com 9 ferramentas em 4 categorias
  (Perception · Interaction · Bridge · Memory). Low (leitura/memória) roda direto; medium/high
  (injetar/clicar/salvar arquivo/executar tool/abrir app) exigem **receibo Ed25519** assinado no navegador
  (WebCrypto, chaves locais), validado no launcher (`v10/bridge-routes.js`: nonce de uso único,
  validade 10 min, hash canônico dos args, raízes autorizadas em `%USERPROFILE%\Projetos`, allowlist de apps).
  Painel: Ferramentas → 🎛️ Agente.
- 🎨 **Design:** temas **Claro, Escuro, Preto, Branco puro e Sistema (claro/escuro automático)**,
  além de Neon JARVIS, Leitura limpa e Alto contraste; tamanho de fonte, largura do texto e
  esconder anúncios. Fica salvo por site.
- 🛡️ **Segurança (VirusTotal):** analisa o link da aba (ou um link colado) e mostra veredito
  (malicioso/suspeito/limpo/não detectado), proporção de motores, última análise e a lista de
  detecções. Usa a chave salva nas opções e só envia a URL para `www.virustotal.com`.

- **Busca no Hacker News (v1.11.0):** caixa de busca injetada em `news.ycombinator.com`
  usando a busca textual do Algolia + API oficial do HN (Firebase) para enriquecer cada
  resultado com pontos, comentários, autor (karma e data da conta), texto de Ask/Show/Jobs,
  data/hora, domínio e até 6 comentários sob demanda. Também navega listas oficiais
  (Top, Novas, Melhores, Ask HN, Show HN e Vagas), com filtro opcional. Só leitura.
- 📋 **Extrair lista de informações:** tabelas, listas, links, e-mails, telefones, preços
  e títulos. Copiar (cola no Excel/Sheets), baixar CSV (`;`, UTF-8 com BOM) ou JSON.
- 🧾 **JSON:** se a página for JSON, mostra formatado com busca e copiar. Em qualquer
  página gera um **resumo em JSON** (título, URL, meta, cabeçalhos, contagens e dados
  extraídos) e pode mandar esse resumo para a IA do Mestre (mesmo consentimento do
  "Enviar página para IA").
- 🎨 **Mudar design:** temas Escuro, Neon ciano (JARVIS), Leitura limpa e Alto contraste;
  tamanho da fonte, largura do texto e esconder anúncios/banners. Só CSS injetado num
  `<style>` próprio; nada é alterado no site. Salvo por site em `chrome.storage.local`,
  com botão **Restaurar original**. Opcional: reaplicar sozinho ao abrir o site (pede
  permissão de host **só do site em uso**, ex. `https://exemplo.com/*`, não de todas as páginas).
- 🧪 **Modo dev:** frameworks detectados, erros do console capturados desde a abertura do
  painel, tempos (Navigation/Paint Timing), cookies (só nomes e contagem, nunca valores),
  chaves do localStorage/sessionStorage, recarregar sem cache, limpar dados do site
  (caixa de confirmação + confirmação final) e abrir a página de extensões.
- 🗒️ **Nota rápida:** copia título, link e seleção da página em formato de nota para
  colar no OneNote/Notepad/onde quiser.
- Removidos na v1.4.0 (redundantes): F12 via launcher e lista de extensões de dev da
  Web Store (apertar F12 continua igual), botões de abrir NotebookLM/OneNote e
  speedtest em duas abas (fast.com continua).

### 💬 Chat (v1.6.2, ampliado na v1.6.3)

O popup ganhou o botão **💬 Chat com IA**, que abre uma página de conversa
(`chat.html`) com histórico local, Enter envia / Shift+Enter quebra
linha, e blocos de código renderizados com `textContent` (nada de HTML do modelo).

- **Provedor:** o seletor usa as APIs de **🤖 APIs de IA** já cadastradas; com
  nenhuma selecionada, quem responde é o **Ollama do launcher** (token da extensão).
- **Histórico:** últimas mensagens em `chrome.storage.local`; o envio ao modelo
  usa janela de 24 mensagens começando por uma pergunta do usuário.
- **📋 Usar seleção:** injeta o texto selecionado na página em uso.
- **✨ Sugerir habilidades:** extrai o **JSON da página em uso** (resumo com título,
  URL, meta, cabeçalhos, contagens, e-mails/telefones/preços e texto curto), manda
  para a IA pedindo de 3 a 6 **habilidades personalizadas para aquela página** em
  JSON estrito e mostra o resultado como bloco `json` na conversa.
- **📥 JSON da página:** insere no campo o JSON extraído, para perguntas de acompanhamento.
- **🗂️ Habilidades salvas (v1.6.3):** toda sugestão válida entra no acervo
  (`chrome.storage.local`, deduplicado por nome, máximo 50). O painel lista nome,
  origem e descrição com **Usar no chat** (monta o follow-up), **⧉ JSON**, **Remover**,
  além de **⬇️ Exportar** (`mestre-habilidades-AAAA-MM-DD.json`) e **🧹 Limpar**.
- **⧉ Copiar** e **↻ Regerar (v1.6.3):** copia a resposta ou refaz a última, mantendo a pergunta.
- **Menu de contexto (v1.6.3):** "💬 Conversar com a IA sobre a seleção" e
  "💬 Abrir chat desta página" abrem o chat já com a aba e o texto certos.
- **Sincronizar cópia carregada:** se o navegador carrega a extensão de outra pasta
  (ex.: Downloads), rode `browser-extension/SINCRONIZAR-CARREGADA.ps1` — ele copia a
  versão atual para o caminho registrado e preserva o ID (remove `key` só na cópia);
  depois é só clicar em **Recarregar**.

### 🪟 Painel lateral (v1.6.4)

O chat abre no **painel lateral** do navegador (Chrome/Edge 114+ via `sidePanel`,
Firefox via `sidebar_action`) quando o botão **💬 Chat com IA** é usado no popup:

- `manifest.json`: permissão `sidePanel` + `side_panel.default_path = chat.html`;
  `manifest-firefox.json`: `sidebar_action.default_panel = chat.html`.
- Sem suporte ao painel, o popup cai para uma aba (`chat.html?tabId=…`).
- O painel **não é aba**: a página alvo é a aba ativa da janela, exibida na barra
  como `🎯 host` e atualizada quando você troca de aba (`tabs.onActivated`/`onUpdated`).
- Texto vindo do menu de contexto chega por `chrome.storage.session` (`pendingPrompt`),
  já que o caminho do painel não aceita query string.
- Layout responsivo abaixo de 520 px: ferramentas em duas colunas, entrada em
  largura total e compositor sempre visível; só o histórico rola. Modelo/provedor
  ficam em uma seção recolhível, com a escolha atual visível no resumo.
- Verificação do layout: `npm --prefix browser-extension run test:chat-layout`
  (requer dependências de `mcp-server/` e Chrome ou Edge instalado;
  `CHROME_PATH` permite outro executável). Usa armazenamento e IA simulados, sem
  acessar o perfil ou o launcher real. `CHAT_SCREENSHOT_DIR` salva capturas opcionais.

A página alvo é a que estava ativa quando o chat abriu (`chat.html?tabId=…`);
se ela fechar, o chat usa a página `http(s)` acessada mais recentemente.

### ⚡ Streaming e utilidades (v1.6.5)

- **Resposta em streaming:** o chat lê o corpo em partes — NDJSON do Ollama
  (`/ollama/chat` com `stream:true`) e SSE do `/chat/completions` — e escreve na
  tela a cada token. Se o corpo não puder ser lido em partes, cai sozinho para a
  chamada normal.
- **⏹ Parar:** o botão Enviar vira *Parar* enquanto a resposta chega
  (`AbortController`); o texto já recebido fica na conversa como interrompido.
- **⬆️ Importar habilidades:** lê um JSON exportado (array ou `{habilidades:[…]}`),
  valida e mescla no acervo sem duplicar nomes.
- **⬇️ Conversa:** baixa a conversa em Markdown (`mestre-conversa-AAAA-MM-DD.md`).

### 🚫 O que a extensão não faz
Mantém a política do projeto: sem esvaziar a Lixeira (a limpeza rápida da v1.4.0 só
limpa TEMP e pede confirmação; a op segura `admin_limpar_temp_sem_lixeira` apaga
apenas itens com mais de 24 h), sem apagar arquivos pessoais e sem desativar
Defender, UAC ou firewall.

### 🛡️ Administração

Seção **Administração** no popup e no botão direito. Cada item chama uma operação fixa
do launcher (`admin_*`, categoria "Administração" em `v10/allowed-operations.json`,
script `scripts/admin-tools.ps1`); a extensão nunca manda comando livre.

- Classes: **leitura**, **execução** e **destrutiva**. Tudo que precisa de administrador abre
  uma janela com UAC visível (`Start-Process -Verb RunAs`).
- Itens de execução, destrutivos ou elevados exigem marcar "Li o que esta operação faz".
  Reiniciar/desligar o PC exigem confirmação dupla (digitar REINICIAR/DESLIGAR + confirmar)
  e são agendados em 60 s, com botão para cancelar.
- Não há comandos para esvaziar a Lixeira, apagar arquivos pessoais ou desligar
  Defender, UAC ou firewall.

## Segurança

A extensão só consegue falar com o launcher se:

1. A variável `MESTRE_EXTENSION_TOKEN` estiver definida no ambiente do launcher
   (ou o token gerado em `v10/data/extension-token.json` estiver configurado na extensão).
2. A origem da extensão (`chrome-extension://<id>` ou `moz-extension://<id>`) for aceita:
   o ID do Chrome/Edge é **fixo** (derivado de `"key"` no `manifest.json`) e já entra
   sozinho na allowlist; IDs extras vão em `MESTRE_EXTENSION_ORIGINS` ou em
   `v10/data/extension-origins.json` (`{"origins": ["moz-extension://<uuid>"]}`).
3. As requisições enviarem os headers `X-Mestre-Client: browser-extension` e `X-Mestre-Extension-Token: <token>`.

Nunca compartilhe o token. Ele é a única credencial da extensão.

Token e configurações ficam em `chrome.storage.local`, sem sincronização entre
dispositivos. Dados de versões anteriores são copiados para armazenamento local
antes de serem removidos de `storage.sync`. Armazenamento local não é cofre criptografado.
Somente URLs HTTP em `127.0.0.1` são aceitas; redirecionamentos são bloqueados.

## Instalação

### 1. Configurar o Launcher

Na versão atual o launcher **gera o token automaticamente** na primeira execução e o salva
em `v10/data/extension-token.json`. Basta iniciar o launcher, abrir o painel em
`http://127.0.0.1:7777` → **Sistema → 🔑 Configurar API** e copiar o token do card
“🧩 Extensão do Navegador”.

Para fixar um token próprio (opcional), defina no PowerShell onde o launcher é iniciado:

```powershell
$env:MESTRE_EXTENSION_TOKEN="seu-token-seguro-aqui"
$env:MESTRE_EXTENSION_ORIGINS="chrome-extension://SEU_ID_AQUI"
node v10/launcher.js
```

> Para descobrir o ID da extensão, carregue-a primeiro no modo desenvolvedor (passo 3) e depois copie o ID exibido.

Você pode permitir múltiplas origens separando por vírgula:

```powershell
$env:MESTRE_EXTENSION_ORIGINS="chrome-extension://ID_CHROME, moz-extension://ID_FIREFOX"
```

### 2. Gerar ícones (se necessário)

Os ícones PNG já estão em `icons/`, gerados a partir do logo oficial (`logo-mestre-transparent.png`). Para regenerá-los junto com `icon.ico`, favicons e ícones do PWA:

```bash
python -m pip install pillow
python scripts/gerar-icones.py
```

### 3. Carregar no Chrome / Edge

1. Abra `chrome://extensions/` (ou `edge://extensions/`).
2. Ative o **Modo desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `browser-extension`.

O ID do Chrome/Edge é fixo (`akdcecciainogmcpknhdfhnlhobbinbc`, derivado do `"key"`
do manifest), então normalmente **não precisa** configurar origem. Só use
`MESTRE_EXTENSION_ORIGINS` se você instalou uma versão antiga do ZIP (ID diferente)
ou usa Firefox (`moz-extension://<uuid>`).

### 4. Configurar a extensão

1. Clique no ícone da extensão → **⚙️ Configurações**.
2. Cole o token copiado do painel (card “🧩 Extensão do Navegador”).
3. (Opcional) Ajuste o modelo de IA e use "🔄 Carregar lista" para puxar os modelos do Ollama.
4. (Opcional) Em **🤖 APIs de IA (LLMs)**, adicione APIs compatíveis com OpenAI, teste
   a conexão e escolha qual usar.
5. Salve.
6. Para usar IA, leia o aviso e marque **Autorizar envio para IA**. O envio de título,
   URL e seleção fica bloqueado até esse consentimento, inclusive no menu de contexto.

Portas locais adicionais exigem permissão opcional do navegador ao salvar.
HTTP é usado apenas no loopback deste computador; servidores remotos não são aceitos.

## Registro das sugestões

A análise completa de funções (o que foi removido/melhorado e os comandos sugeridos)
está em `../sugestoes/ANALISE-EXTENSAO-SUGESTOES.html`.

## Distribuição

Requisitos: Node.js e PowerShell do Windows. A extensão não depende de pacotes npm externos; não precisa de `npm install`.

Para validar e gerar os pacotes:

```bash
# Chrome / Edge
node --test browser-extension/build.test.js browser-extension/settings.test.js
node browser-extension/build.js chrome

# Firefox
node browser-extension/build.js firefox
```

O arquivo será gerado em `browser-extension/dist/mestre-do-pc-extension-<target>-v<versao>.zip`.

O build valida nome, descrição (até 132 caracteres), versão e presença dos recursos.
O `manifest.json` fica na raiz do ZIP. Arquivos obrigatórios ausentes interrompem o
build sem substituir o ZIP anterior. O pacote Firefox recebe seu próprio manifesto.

### Antes de enviar à Chrome Web Store

1. Extraia o ZIP e carregue a pasta extraída em `chrome://extensions/` pelo botão **Carregar sem compactação**.
2. Configure token e origem no launcher. Confira status, opções, popup, menu de contexto e envio para IA; teste limpeza apenas quando quiser executá-la.
3. Revise nome, descrição e ícones PNG (16, 32, 48 e 128 pixels). A versão atual é `1.0.2`; cada envio posterior exige uma versão maior nos dois manifestos e em `package.json`.
4. Prepare descrição da loja, capturas de tela, imagens promocionais, URLs de suporte/privacidade e declarações sobre permissões e dados enviados para IA.
5. Envie o ZIP pelo painel da conta de desenvolvedor quando todos os testes e materiais estiverem completos.

Como os textos estão diretamente em português e não existe pasta `_locales`, o manifesto não declara `default_locale`.
O ZIP gerado não comprova aprovação da loja nem substitui teste funcional no navegador.

Referências oficiais: [preparar extensão](https://developer.chrome.com/docs/webstore/prepare),
[default_locale](https://developer.chrome.com/docs/extensions/reference/manifest/default-locale),
[página da loja](https://developer.chrome.com/docs/webstore/best_listing).

Texto sugerido, categoria e minuta de privacidade: [STORE-LISTING.md](STORE-LISTING.md).

### Teste no Chrome

```powershell
npm.cmd --prefix browser-extension run test:e2e
```

O teste usa Chrome instalado e Puppeteer já incluído no `chrome-devtools-mcp` do
projeto. Abre perfil temporário, verifica migração do token, consentimento, opções
e comando com resposta simulada. Não executa manutenção real. `CHROME_PATH` permite
indicar outro executável do Chrome. Firefox é validado no pacote, não neste teste.

Sem script permanente nas páginas, não há listeners `unload`, WebSockets ou WebRTC
injetados pela extensão. Botões do popup funcionam enquanto consultas de status
ocorrem em paralelo. Testes manuais de navegação voltar/avançar, diferentes versões
do navegador e rede lenta continuam parte da revisão antes da publicação.

### Firefox

O Firefox usa o arquivo `manifest-firefox.json` durante o build. A principal diferença é que o background usa `scripts` em vez de `service_worker`, e inclui `browser_specific_settings` com o ID da extensão.

## Desenvolvimento

Arquivos principais:

- `manifest.json` — configuração da extensão (Chrome/Edge).
- `manifest-firefox.json` — configuração da extensão (Firefox).
- `popup.html` / `popup.js` — interface e ações do popup.
- `background.js` — service worker, menu de contexto e chamadas ao launcher.
- `imagem.html`/`imagem.js`, `imagem-core.js`, `imagem-loader.js`, `ocr.js` — menu de imagem (Extrair texto, Traduzir, Salvar na memória, Conversar).
- `settings.js` — armazenamento local, migração e acesso ao app local.
- `options.html` / `options.js` — página de configurações.
- `build.js` — script de empacotamento.
- `tools.html` / `tools.js` — painel de Ferramentas e Administração.
- `tools-core.js` — funções puras (extração, CSV, JSON, temas, catálogo de administração), testadas em `tools-core.test.js`.
- `page-scripts.js` — funções injetadas na aba com `chrome.scripting` (autocontidas).
- `tools-actions.js` — design por site e abertura do painel.
- `mestre-api.js` — chamadas ao launcher (`/run`, `/run-status`, `/ollama/chat`).

### Quando é preciso recarregar (↻)

Só alguns componentes leem o disco na hora. Use esta tabela para não perder tempo
(nem cair em "por que minha mudança não apareceu?"):

| Componente alterado | Precisa recarregar? |
|---|---|
| `manifest.json` (versão, permissões, `side_panel`, `key`) | **Sim** |
| `background.js` (service worker) | **Sim** |
| `page-scripts.js` (script injetado) | **Sim** + recarregar a página alvo |
| `popup.html` / `popup.js` | Não (só reabrir o popup) |
| `options.html` / `options.js` | Não (só reabrir a página) |
| `chat.html`, `chat.js`, `tools.html` | Não (só recarregar a aba/painel) |

### Onde ver erro e log

1. **Erros da extensão**: `chrome://extensions` → botão **Errors** no card. É o primeiro
   lugar a olhar quando "nada acontece" (import quebrado, manifest inválido).
2. **Popup**: abra o popup → clique com o botão direito → **Inspect** → aba **Console**.
3. **Service worker** (menus de contexto, `background.js`): no card da extensão, clique em
   **service worker** (ou em *Inspect views*) → Console. Ele **hiberna**: ao reabrir, os
   `console.log` antigos somem.
4. **Página do chat / painel lateral**: botão direito → **Inspect**.

### Por que "carregou mas não funciona"

Causa mais comum: **arquivo importado fora do pacote**. O módulo existe na fonte, o
`build.js` não o inclui e o `import` quebra em runtime (aconteceu com
`llm-providers.js`). O `build.js` e o `build.test.js` agora falham nesse caso —
rode `npm test` antes de publicar.

Outra: **service worker antigo em cache**. Depois de mexer em `background.js` ou no
manifest, clique em **Recarregar**; fechar e abrir o popup não basta.

### Autocomplete das APIs do Chrome

Para ter sugestões de `chrome.*` no editor:

```bash
npm i -D chrome-types
```

e crie `jsconfig.json` na pasta com:

```json
{ "compilerOptions": { "types": ["chrome-types"], "checkJs": false }, "include": ["*.js"] }
```

O pacote acompanha o Chromium e vale atualizar junto com o navegador. As páginas da
extensão usam ES modules (`<script type="module">`), então todo `import` relativo
precisa estar empacotado — é o que o teste de build verifica.

## Permissões

- `storage`: salvar token, URLs e consentimento neste perfil.
- `activeTab`: obter a aba ativa para enviar página/selection.
- `contextMenus`: menu de contexto.
- `scripting`: extrair seleção da página.
- `host_permissions`: acesso apenas a `http://127.0.0.1:7777/*` (launcher local).
- `notifications`: resultados e erros das ações do menu de contexto.
- `sidePanel`: abrir o chat no painel lateral (Chrome/Edge 114+); no Firefox o
  equivalente é o `sidebar_action` do manifesto (não usa permissão).
- `optional_host_permissions`: outras portas de `127.0.0.1`, solicitadas ao configurar apps locais;
  `http(s)://*/*` só se você ligar "Reaplicar sozinho ao abrir o site" no Design.

Não há `content_scripts` nem recursos públicos em `<all_urls>`. A leitura da página
usa `activeTab` e `scripting` somente após ação explícita (popup ou botão direito).
Sem a permissão opcional, o design salvo é reaplicado quando você abre o popup no site.

## Atualizar a extensão carregada sem compactação

Depois de `git pull`, abra `edge://extensions` (ou `chrome://extensions`) e clique em
**Recarregar** (↻) no card "Mestre do PC - Integração". O token e as opções ficam.
