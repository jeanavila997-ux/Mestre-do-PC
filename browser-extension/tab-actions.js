/**
 * Ações de abas no perfil do navegador (precisa da permissão "tabs").
 * Usado pelo popup e pelo service worker.
 */

function isJunkUrl(url = "") {
  return /^(about:blank|chrome:\/\/newtab|edge:\/\/newtab|chrome:\/\/new-tab-page|edge:\/\/new-tab-page)/i.test(url)
    || url === "";
}

function normalizeUrl(url = "") {
  try {
    const u = new URL(url);
    u.hash = "";
    if (u.pathname === "/") u.pathname = "";
    return u.toString();
  } catch {
    return url;
  }
}

export async function listTabs() {
  const tabs = await chrome.tabs.query({});
  return tabs.map((tab) => ({
    id: tab.id,
    title: tab.title || "(sem título)",
    url: tab.url || "",
    discarded: Boolean(tab.discarded),
    pinned: Boolean(tab.pinned),
    active: Boolean(tab.active),
    audible: Boolean(tab.audible),
  }));
}

export async function summarizeMemory() {
  const tabs = await listTabs();
  const byHost = new Map();
  for (const tab of tabs) {
    let host = "(interno)";
    try { host = new URL(tab.url).host || host; } catch { /* ignore */ }
    byHost.set(host, (byHost.get(host) || 0) + 1);
  }
  const top = [...byHost.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return {
    total: tabs.length,
    discarded: tabs.filter((t) => t.discarded).length,
    pinned: tabs.filter((t) => t.pinned).length,
    audible: tabs.filter((t) => t.audible).length,
    topHosts: top,
  };
}

export async function closeJunkTabs() {
  const tabs = await chrome.tabs.query({});
  const closable = tabs.filter((tab) => !tab.pinned && !tab.active && isJunkUrl(tab.url || ""));
  const ids = closable.map((t) => t.id).filter((id) => Number.isInteger(id));
  if (ids.length) await chrome.tabs.remove(ids);
  return { closed: ids.length, remaining: tabs.length - ids.length };
}

export async function closeDuplicateTabs() {
  const tabs = await chrome.tabs.query({});
  const seen = new Set();
  const ids = [];
  for (const tab of tabs) {
    if (tab.pinned || tab.active) continue;
    const key = normalizeUrl(tab.url || "");
    if (!key) continue;
    if (seen.has(key)) ids.push(tab.id);
    else seen.add(key);
  }
  const valid = ids.filter((id) => Number.isInteger(id));
  if (valid.length) await chrome.tabs.remove(valid);
  return { closed: valid.length };
}

export async function discardInactiveTabs() {
  const tabs = await chrome.tabs.query({});
  let discarded = 0;
  for (const tab of tabs) {
    if (!isIdleCandidate(tab)) continue;
    if (!Number.isInteger(tab.id)) continue;
    try {
      await chrome.tabs.discard(tab.id);
      discarded += 1;
    } catch {
      /* algumas abas internas não aceitam discard */
    }
  }
  return { discarded };
}

/** Abas sem uso há mais de 30 min (quando o navegador informa lastAccessed). */
const OCIOSIDADE_MINIMA_MS = 30 * 60 * 1000;

function isIdleCandidate(tab) {
  if (tab.pinned || tab.active || tab.audible || tab.discarded) return false;
  if (tab.lastAccessed) return Date.now() - tab.lastAccessed >= OCIOSIDADE_MINIMA_MS;
  return true;
}

/** Quantas abas seriam descartadas agora, sem descartar nada. */
export async function discardPreview() {
  const tabs = await chrome.tabs.query({});
  return { count: tabs.filter(isIdleCandidate).length };
}

/** Descarta as outras abas do MESMO site da aba atual (exceto a ativa e as pinadas). */
export async function discardTabsOfSite(tabUrl) {
  const host = hostOf(tabUrl);
  if (!host) throw new Error("Página atual não tem um site (interna do navegador).");
  const tabs = await chrome.tabs.query({});
  const ids = tabs
    .filter((tab) => hostOf(tab.url) === host && !tab.pinned && !tab.active && !tab.discarded)
    .map((tab) => tab.id)
    .filter((id) => Number.isInteger(id));
  if (ids.length) await chrome.tabs.discard(ids);
  return { discarded: ids.length, host };
}

function hostOf(url = "") {
  try { return new URL(url).host || ""; } catch { return ""; }
}

/** Lista título + URL de todas as abas, na ordem das janelas. */
export async function listAllUrls() {
  const tabs = await chrome.tabs.query({});
  return tabs.map((tab) => ({ title: tab.title || "(sem título)", url: tab.url || "" }));
}

/* ---------- Favoritos do menu (mesma massa do painel Ferramentas → ⭐ Favoritos) ---------- */

export const FAVORITOS_CHAVE = "mestreFavoritos";
const LIMITE_FAVORITOS = 300;

/** Normaliza a lista gravada (forma { id, url, titulo, categoria, criadoEm }). */
export function normalizarFavoritos(lista) {
  return (Array.isArray(lista) ? lista : []).filter(
    (f) => f && typeof f === "object" && /^https?:/i.test(String(f.url || "")),
  ).slice(0, LIMITE_FAVORITOS);
}

/**
 * Insere (ou atualiza) um favorito: novos primeiro, dedupe por URL, teto fixo.
 * O service worker grava o resultado na chave "mestreFavoritos"; o painel
 * Ferramentas usa a mesma forma de item.
 */
export function inserirFavorito(lista, { url, titulo = "", categoria = "" } = {}) {
  const entrada = String(url || "").trim();
  if (!/^https?:/i.test(entrada)) throw new Error("Favorito precisa de URL http(s).");
  const item = {
    id: `fav-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`,
    url: entrada,
    titulo: (String(titulo || "").trim() || entrada).slice(0, 200),
    categoria: String(categoria || "").trim().slice(0, 60),
    criadoEm: new Date().toISOString(),
  };
  const restantes = normalizarFavoritos(lista).filter((f) => f.url !== entrada);
  const lista2 = [item, ...restantes];
  return { lista: lista2, adicionado: true, item };
}

export async function openSpeedtest() {
  // Uma aba só: fast.com. O Mestre já tem medições próprias no launcher
  // (browser_speedtest_mini, teste_download_cloudflare) para medir sem abrir site.
  await chrome.tabs.create({ url: "https://fast.com" });
}
