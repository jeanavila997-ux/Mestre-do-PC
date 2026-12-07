/**
 * Background service worker for Mestre do PC browser extension.
 * Menus de contexto enxutos + toda a fala com o launcher via mestre-api.js.
 */

import { applySavedDesign, hasAutoDesignPermission, openToolsWindow } from "./tools-actions.js";
import { askMestreAI, runOperation } from "./mestre-api.js";
import { ITENS_MENU_IMAGEM, acaoDoMenuImagem, montarPedidoImagem } from "./imagem-core.js";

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
];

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
    { id: "mestre-chat-ia", title: "💬 Mestre do PC: Conversar com a IA sobre a seleção", contexts: ["selection"] },
    { id: "mestre-chat-pagina", title: "💬 Mestre do PC: Abrir chat desta página", contexts: ["page"] },
  ];
  for (const item of items) {
    chrome.contextMenus.create(item);
  }
  chrome.contextMenus.create({ id: "mestre-ferramentas", title: "🧰 Mestre do PC: Ferramentas", contexts: ["page", "selection"] });
  for (const t of FERRAMENTAS_MENU) {
    chrome.contextMenus.create({ id: "mestre-tool-" + t.id, parentId: "mestre-ferramentas", title: t.title, contexts: ["page", "selection"] });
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
