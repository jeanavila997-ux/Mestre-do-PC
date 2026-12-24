/**
 * Background service worker for Mestre do PC browser extension.
 * Menus de contexto enxutos + toda a fala com o launcher via mestre-api.js.
 */

import { applySavedDesign, hasAutoDesignPermission, openToolsWindow } from "./tools-actions.js";
import { askMestreAI, chatWithAI, runOperation } from "./mestre-api.js";
import { ITENS_MENU_IMAGEM, acaoDoMenuImagem, montarPedidoImagem } from "./imagem-core.js";
import { extractPageRaw } from "./page-scripts.js";
import { getSettings } from "./settings.js";
import { FAVORITOS_CHAVE, inserirFavorito } from "./tab-actions.js";

// Menu de contexto enxuto: 3 ações de um clique + 1 submenu com o painel.
// Todas as ferramentas e as 30 ops de administração continuam no popup/painel.
const FERRAMENTAS_MENU = [
  { id: "pesquisa", title: "🔎 Pesquisar nesta página / na web" },
  { id: "extrair", title: "📋 Extrair lista de informações" },
  { id: "markdown", title: "📝 Markdown completo da página" },
  { id: "json", title: "🧾 JSON / resumo em JSON" },
  { id: "design", title: "🎨 Mudar design da página" },
  { id: "dev", title: "🧪 Modo dev" },
  { id: "apps", title: "🗒️ Copiar página como nota" },
  { id: "seguranca", title: "🛡️ Analisar link no VirusTotal" },
  { id: "favoritos", title: "⭐ Favoritos" },
  { id: "tradutor", title: "🌐 Traduzir página" },
];

/** Submenu de análise da página (texto vai para o chat lateral com contexto extraído). */
const PAGINA_MENU = [
  { id: "pagina-explicar", title: "📖 Explicar esta página" },
  { id: "pagina-resumir", title: "📝 Resumir esta página" },
  { id: "pagina-melhorias", title: "🧭 Sugerir melhorias" },
  { id: "pagina-dependencias", title: "🔗 Apontar dependências" },
  { id: "pagina-design", title: "🎨 Revisar design" },
];

/** Instrução de cada ação da página (enviada com o contexto extraído). */
const INSTRUCOES_PAGINA = {
  "pagina-explicar": "Explique esta página com precisão: do que trata, quem escreve, estrutura e o que o leitor deve concluir.",
  "pagina-resumir": "Resuma esta página em até 10 bullets curtos, sem inventar informação. Destaque números e nomes próprios.",
  "pagina-melhorias": "Com base no conteúdo (não no estilo), sugira melhorias concretas: o que falta, o que está confuso e o que daria mais valor ao leitor.",
  "pagina-dependencias": "Aponte as dependências desta página: bibliotecas, scripts externos, fontes de dados, serviços e referências citados (do conteúdo, scripts e links). Liste em bullets com por quê.",
  "pagina-design": "Faça uma revisão de design: hierarquia visual, tipografia, cores, espaçamento e acessibilidade. Liste problemas por severidade e uma correção para cada.",
};

function notify(title, message) {
  return chrome.notifications.create({
    type: "basic",
    iconUrl: "icons/icon128.png",
    title,
    message: String(message).slice(0, 180),
  });
}

/** Abre o chat no painel lateral quando existir; senão cai para uma aba.
 *  O texto vindo do menu de contexto vai por storage.session (o caminho do
 *  painel não aceita query string). */
async function abrirChat({ tabId, texto = "" } = {}) {
  const alvo = Number.isInteger(tabId) ? tabId : undefined;
  if (texto) {
    try { await chrome.storage.session.set({ pendingPrompt: String(texto).slice(0, 4000) }); } catch { /* sem session storage */ }
  }
  if (chrome.sidePanel?.open) {
    try {
      if (alvo != null) await chrome.sidePanel.open({ tabId: alvo });
      else {
        const janela = await chrome.windows.getCurrent();
        await chrome.sidePanel.open({ windowId: janela.id });
      }
      return true;
    } catch { /* sem gesto/permissão: cai para aba */ }
  }
  const params = new URLSearchParams();
  if (alvo != null) params.set("tabId", String(alvo));
  if (texto) params.set("texto", String(texto).slice(0, 4000));
  await chrome.tabs.create({ url: "chat.html" + (params.toString() ? "?" + params.toString() : "") });
  return false;
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  const items = [
    { id: "mestre-diagnostico", title: "🖥️ Mestre do PC: Diagnóstico rápido", contexts: ["page", "selection"] },
    { id: "mestre-limpeza", title: "🧹 Mestre do PC: Limpeza rápida", contexts: ["page", "selection"] },
    { id: "mestre-analisar-texto", title: "🧠 Mestre do PC: Analisar com IA", contexts: ["selection"] },
    { id: "mestre-analise-api", title: "🧿 Analisar seleção com provedor de IA (API)", contexts: ["selection"] },
    { id: "mestre-chat-ia", title: "💬 Mestre do PC: Conversar com a IA sobre a seleção", contexts: ["selection"] },
    { id: "mestre-chat-pagina", title: "💬 Mestre do PC: Abrir chat desta página", contexts: ["page"] },
    { id: "mestre-favoritar", title: "⭐ Mestre do PC: Favoritar esta página", contexts: ["page"] },
  ];
  for (const item of items) {
    chrome.contextMenus.create(item);
  }
  chrome.contextMenus.create({ id: "mestre-ferramentas", title: "🧰 Mestre do PC: Ferramentas", contexts: ["page", "selection"] });
  for (const t of FERRAMENTAS_MENU) {
    chrome.contextMenus.create({ id: "mestre-tool-" + t.id, parentId: "mestre-ferramentas", title: t.title, contexts: ["page", "selection"] });
  }
  chrome.contextMenus.create({ id: "mestre-pagina", title: "📄 Mestre do PC: Página (IA)", contexts: ["page"] });
  for (const sub of PAGINA_MENU) {
    chrome.contextMenus.create({ id: "mestre-" + sub.id, parentId: "mestre-pagina", title: sub.title, contexts: ["page"] });
  }
  chrome.contextMenus.create({ id: "mestre-img", title: "🖼️ Mestre do PC: Imagem", contexts: ["image"] });
  for (const item of ITENS_MENU_IMAGEM) {
    chrome.contextMenus.create({ id: item.id, parentId: "mestre-img", title: item.title, contexts: ["image"] });
  }
  chrome.contextMenus.create({
    id: "mestre-admin-painel",
    parentId: "mestre-ferramentas",
    title: "🛡️ Painel de administração",
    contexts: ["page", "selection"],
  });
});

// Com a permissão opcional concedida (por site), reaplica o design salvo a cada carregamento.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab?.url) return;
  try {
    if (await hasAutoDesignPermission(tab.url)) await applySavedDesign(tabId, tab.url);
  } catch { /* sem permissão para esta aba */ }
});

/** Monta o prompt do submenu “Página (IA)” com o contexto lido da aba. */
function montarPromptPagina(acao, cru) {
  const texto = String(cru?.text || "").replace(/\s+\n/g, "\n").trim().slice(0, 6000);
  const headings = (Array.isArray(cru?.headings) ? cru.headings : []).slice(0, 40)
    .map((h) => `${"#".repeat(Number(h.level) || 2)} ${h.text}`).join("\n");
  const meta = cru?.meta?.description ? `\nDescrição meta: ${cru.meta.description}` : "";
  return [
    INSTRUCOES_PAGINA[acao] || INSTRUCOES_PAGINA["pagina-explicar"],
    "",
    `Página: ${cru?.title || "(sem título)"}\nURL: ${cru?.url || ""}${meta}`,
    headings ? `\nEstrutura de títulos:\n${headings}` : "",
    `\nTexto da página (recortado):\n${texto || "(vazio)"}`,
  ].filter(Boolean).join("\n");
}

/** Lê a página ativa (activeTab do clique) e abre o chat com o prompt pronto. */
async function analisarPaginaMenu(acao, tab) {
  const settings = await getSettings();
  if (settings.allowPageAnalysis !== true) {
    await notify("Mestre do PC - Página", "Autorize o envio de título, URL e texto para IA nas opções da extensão.");
    return;
  }
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractPageRaw });
  const prompt = montarPromptPagina(acao, r?.result || {});
  await abrirChat({ tabId: tab?.id, texto: prompt.slice(0, 4000) });
}

/** Grava a página ativa nos favoritos do menu (a mesma lista do painel). */
async function favoritarAba(tab) {
  if (!/^https?:/i.test(tab?.url || "")) {
    await notify("Mestre do PC - Favoritos", "Página interna não pode ser favoritada (só http/https).");
    return;
  }
  const gravados = await chrome.storage.local.get(FAVORITOS_CHAVE);
  const { lista, item } = inserirFavorito(gravados[FAVORITOS_CHAVE], {
    url: tab.url,
    titulo: tab.title,
  });
  await chrome.storage.local.set({ [FAVORITOS_CHAVE]: lista });
  await notify("Mestre do PC - Favoritos", `⭐ Favoritado: ${item.titulo}`);
}

/** Analisa a seleção com o PROVEDOR ativo (API direta: OpenAI-compatível/Gemini) */
async function analisarComProvedor(info, tab) {
  const settings = await getSettings();
  if (settings.allowPageAnalysis !== true) {
    await notify("Mestre do PC - Análise", "Autorize o envio de título, URL e seleção para IA nas opções da extensão.");
    return;
  }
  const resposta = await chatWithAI([{
    role: "user",
    content: `Contexto da página: ${tab?.title || ""}\nURL: ${tab?.url || ""}\n\nTexto selecionado:\n${String(info.selectionText || "").slice(0, 4000)}\n\nAnalise o texto acima de forma útil e direta.`,
  }]);
  await notify("Mestre do PC - Análise", resposta);
}

/* Ponte para os content scripts (ex.: tradutor): chamada LLM com resposta única. */
chrome.runtime.onMessage.addListener((msg, sender, enviarResposta) => {
  if (msg?.type !== "mestre-chat-lote" || sender.id !== chrome.runtime.id) return false;
  const mensagens = (Array.isArray(msg.mensagens) ? msg.mensagens : [])
    .filter((m) => m && typeof m?.content === "string" && m.content.length <= 8000)
    .slice(0, 6);
  if (!mensagens.length) {
    enviarResposta({ ok: false, erro: "Nada para enviar." });
    return false;
  }
  chatWithAI(mensagens)
    .then((texto) => enviarResposta({ ok: true, texto: String(texto).slice(0, 16000) }))
    .catch((e) => enviarResposta({ ok: false, erro: String(e?.message || e).slice(0, 400) }));
  return true; // resposta assíncrona
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    const menuId = String(info.menuItemId);
    const acaoImagem = acaoDoMenuImagem(menuId);
    if (acaoImagem) {
      const pedido = montarPedidoImagem(acaoImagem, info, tab);
      if (!pedido) {
        await notify("Mestre do PC - Imagem", "Tipo de imagem não suportado (use PNG, JPG, WebP, GIF ou BMP).");
        return;
      }
      // Dados (podem ser MBs em data: URLs) vão por storage.session, não por query string.
      const id = crypto.randomUUID();
      await chrome.storage.session.set({ ["pendingImagem:" + id]: pedido });
      await chrome.tabs.create({ url: chrome.runtime.getURL("imagem.html?id=" + id) });
      return;
    }
    if (menuId === "mestre-admin-painel") {
      await openToolsWindow("admin", tab);
      return;
    }
    if (menuId.startsWith("mestre-tool-")) {
      await openToolsWindow(menuId.slice("mestre-tool-".length), tab);
      return;
    }
    if (menuId === "mestre-favoritar") {
      await favoritarAba(tab);
      return;
    }
    const acaoPagina = menuId.startsWith("mestre-pagina-") ? menuId.slice("mestre-".length) : "";
    if (INSTRUCOES_PAGINA[acaoPagina]) {
      await analisarPaginaMenu(acaoPagina, tab);
      return;
    }
    if (menuId === "mestre-analise-api" && info.selectionText) {
      await analisarComProvedor(info, tab);
      return;
    }
    if (menuId === "mestre-chat-ia" || menuId === "mestre-chat-pagina") {
      // Texto do menu vai por storage.session: o painel lateral abre sem query.
      await abrirChat({
        tabId: tab?.id,
        texto: menuId === "mestre-chat-ia" ? info.selectionText : "",
      });
      return;
    }
    if (menuId === "mestre-diagnostico") {
      await runOperation("diagnostico_completo");
      await notify("Mestre do PC", "Diagnóstico iniciado no app local — veja a saída pelo popup ou pelo painel.");
    } else if (menuId === "mestre-limpeza") {
      await runOperation("limpeza_rapida_completa");
      await notify("Mestre do PC", "Limpeza rápida iniciada no app local (não toca na Lixeira).");
    } else if (menuId === "mestre-analisar-texto" && info.selectionText) {
      const answer = await askMestreAI(
        `Contexto da página: ${tab?.title || ""}\nURL: ${tab?.url || ""}\n\nTexto selecionado:\n${info.selectionText}\n\nCom base nisso, sugira ações de automação ou manutenção do Windows, se aplicável.`,
      );
      await notify("Mestre do PC - Análise", answer);
    }
  } catch (e) {
    await notify("Mestre do PC - Erro", e.message);
  }
});
