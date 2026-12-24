/**
 * Funções injetadas na aba com chrome.scripting.executeScript.
 * Cada função precisa ser autocontida (sem variáveis de fora), porque o
 * navegador serializa só o corpo dela. Nada aqui envia dados para fora.
 */

/** Lê a página (mundo isolado): texto, tabelas, listas, links, títulos e metadados. */
export function extractPageRaw() {
  const clip = (s, n = 500) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const tables = [...document.querySelectorAll("table")].slice(0, 30).map((t) =>
    [...t.rows].slice(0, 500).map((r) => [...r.cells].slice(0, 30).map((c) => clip(c.innerText, 300))));
  const lists = [...document.querySelectorAll("ul, ol")]
    .filter((l) => !l.closest("nav, header, footer") && l.children.length >= 2)
    .slice(0, 50)
    .map((l) => [...l.children].filter((li) => li.tagName === "LI").slice(0, 300).map((li) => clip(li.innerText, 300)).filter(Boolean))
    .filter((items) => items.length);
  const seen = new Set();
  const links = [];
  const mailtos = [];
  const tels = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const href = a.href;
    if (href.startsWith("mailto:")) { mailtos.push(decodeURIComponent(href.slice(7).split("?")[0])); continue; }
    if (href.startsWith("tel:")) { tels.push(decodeURIComponent(href.slice(4))); continue; }
    if (!/^https?:/.test(href) || seen.has(href)) continue;
    seen.add(href);
    links.push({ text: clip(a.innerText || a.title || a.getAttribute("aria-label"), 200), href });
    if (links.length >= 2000) break;
  }
  const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].slice(0, 300)
    .map((h) => ({ level: Number(h.tagName[1]), text: clip(h.innerText, 300) })).filter((h) => h.text);
  const meta = {};
  for (const m of document.querySelectorAll("meta[name], meta[property]")) {
    const key = m.getAttribute("name") || m.getAttribute("property");
    if (/^(description|keywords|author|og:|twitter:|robots|generator)/i.test(key)) meta[key] = clip(m.content, 300);
  }
  const canonical = document.querySelector("link[rel=canonical]")?.href;
  if (canonical) meta.canonical = canonical;
  const contentType = document.contentType || "";
  const bodyText = document.body ? document.body.innerText : "";
  return {
    title: document.title,
    url: location.href,
    lang: document.documentElement.lang || "",
    contentType,
    meta,
    tables,
    lists,
    links,
    mailtos,
    tels,
    headings,
    images: document.images.length,
    text: bodyText.slice(0, 400000),
    selection: String(window.getSelection() || "").trim().slice(0, 4000),
    generatedAt: new Date().toISOString(),
  };
}

/** Aplica ou remove o CSS do design (mundo isolado). Só mexe num <style> próprio. */
export function applyDesignCss(css) {
  const id = "mestre-do-pc-design";
  let el = document.getElementById(id);
  if (!css) { el?.remove(); return false; }
  if (!el) {
    el = document.createElement("style");
    el.id = id;
    (document.head || document.documentElement).appendChild(el);
  }
  el.textContent = css;
  return true;
}

/** Mundo MAIN: começa a guardar erros do console a partir de agora. */
export function installDevHook() {
  if (window.__mestreDevHook) return { installed: false, errors: window.__mestreDevHook.errors.length };
  const errors = [];
  const push = (kind, msg) => { if (errors.length < 200) errors.push({ kind, msg: String(msg).slice(0, 500), at: Date.now() }); };
  const original = console.error;
  console.error = function (...args) {
    push("console.error", args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === "object" ? (() => { try { return JSON.stringify(a); } catch { return String(a); } })() : a)).join(" "));
    return original.apply(this, args);
  };
  window.addEventListener("error", (e) => push("erro", `${e.message} (${e.filename || ""}:${e.lineno || ""})`));
  window.addEventListener("unhandledrejection", (e) => push("promise", e.reason?.stack || e.reason));
  window.__mestreDevHook = { errors, since: Date.now() };
  return { installed: true, errors: 0 };
}

/** Mundo MAIN: frameworks, erros capturados, tempos de carregamento e armazenamento (sem valores). */
export function collectDevInfo() {
  const w = window;
  const fw = [];
  const has = (cond, name) => { try { if (cond()) fw.push(name); } catch { /* ignore */ } };
  has(() => w.React || w.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.size || document.querySelector("[data-reactroot]"), "React");
  has(() => w.__NEXT_DATA__ || document.getElementById("__next"), "Next.js");
  has(() => w.Vue || w.__VUE__ || document.querySelector("[data-v-app]"), "Vue");
  has(() => w.__NUXT__, "Nuxt");
  has(() => w.ng || document.querySelector("[ng-version]"), "Angular");
  has(() => document.querySelector("[class*='svelte-']"), "Svelte");
  has(() => w.jQuery, "jQuery");
  has(() => w.__remixContext, "Remix");
  has(() => document.querySelector("astro-island"), "Astro");
  has(() => w.wp || document.querySelector("link[href*='wp-content']"), "WordPress");
  has(() => w.Shopify, "Shopify");
  has(() => document.querySelector("[class*='tw-'], [class~='flex'][class*='px-']"), "Tailwind (provável)");
  has(() => w.gtag || w.dataLayer, "Google Analytics/Tag Manager");
  const nav = performance.getEntriesByType("navigation")[0];
  const paints = Object.fromEntries(performance.getEntriesByType("paint").map((p) => [p.name, Math.round(p.startTime)]));
  const timing = nav ? {
    ttfbMs: Math.round(nav.responseStart - nav.requestStart),
    domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
    loadMs: Math.round(nav.loadEventEnd),
    transferKB: Math.round((nav.transferSize || 0) / 1024),
    tipo: nav.type,
    ...paints,
  } : { observacao: "Navigation Timing indisponível." };
  const resources = performance.getEntriesByType("resource");
  const local = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); local.push([k, (localStorage.getItem(k) || "").length]); } } catch { /* bloqueado */ }
  const session = [];
  try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); session.push([k, (sessionStorage.getItem(k) || "").length]); } } catch { /* bloqueado */ }
  return {
    url: location.href,
    frameworks: fw,
    erros: w.__mestreDevHook ? w.__mestreDevHook.errors.slice(-50) : [],
    errosDesde: w.__mestreDevHook ? w.__mestreDevHook.since : null,
    tempo: timing,
    recursos: resources.length,
    cookieString: (() => { try { return document.cookie; } catch { return ""; } })(),
    localStorage: local,
    sessionStorage: session,
    serviceWorker: Boolean(navigator.serviceWorker?.controller),
  };
}

/** Limpa os dados do site acessíveis pela página. Só roda depois da confirmação no painel. */
export async function clearSiteData() {
  const done = [];
  try { const n = localStorage.length; localStorage.clear(); done.push(`localStorage (${n})`); } catch { /* ignore */ }
  try { const n = sessionStorage.length; sessionStorage.clear(); done.push(`sessionStorage (${n})`); } catch { /* ignore */ }
  try {
    const names = document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter(Boolean);
    const host = location.hostname;
    const parts = host.split(".");
    const domains = [""];
    for (let i = 0; i < parts.length - 1; i++) domains.push("; domain=." + parts.slice(i).join("."));
    for (const name of names) for (const d of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
    done.push(`cookies visíveis (${names.length})`);
  } catch { /* ignore */ }
  try { if (self.caches) { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); done.push(`Cache Storage (${keys.length})`); } } catch { /* ignore */ }
  try {
    if (indexedDB.databases) {
      const dbs = await indexedDB.databases();
      dbs.forEach((db) => db.name && indexedDB.deleteDatabase(db.name));
      done.push(`IndexedDB (${dbs.length})`);
    }
  } catch { /* ignore */ }
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
    await Promise.all(regs.map((r) => r.unregister()));
    done.push(`service workers (${regs.length})`);
  } catch { /* ignore */ }
  return done;
}

/** Lê seleção, título e URL para copiar como nota. */
export function readNoteContext() {
  return { title: document.title, url: location.href, selection: String(window.getSelection() || "").trim().slice(0, 2000) };
}

/* ---------- Markdown completo da página (roda na aba) ---------- */

/**
 * Converte a página atual em Markdown. Roda no ISOLATED world da aba:
 * lê só o que já está renderizado e não envia nada para fora.
 */
export function pageToMarkdown() {
  const titulo = String(document.title || "").trim();
  const url = location.href;
  const LIMITE = 200000;
  const saida = [];
  let tamanho = 0;

  const texto = (el) => String(el?.innerText || el?.textContent || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const inline = (node) => {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.replace(/\s+/g, " ");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    const dentro = [...node.childNodes].map(inline).join("");
    if (tag === "strong" || tag === "b") return dentro.trim() ? `**${dentro.trim()}**` : "";
    if (tag === "em" || tag === "i") return dentro.trim() ? `*${dentro.trim()}*` : "";
    if (tag === "code") return dentro.trim() ? "`" + dentro.trim() + "`" : "";
    if (tag === "br") return "  \n";
    if (tag === "img") {
      const alt = (node.getAttribute("alt") || "").replace(/[\[\]]/g, "").slice(0, 120);
      const src = node.currentSrc || node.src || "";
      return src ? `![${alt}](${src})` : "";
    }
    if (tag === "a") {
      const href = node.href || "";
      const rotulo = dentro.trim() || href;
      if (!href || href.startsWith("javascript:")) return rotulo;
      return `[${rotulo}](${href})`;
    }
    return dentro;
  };

  const pular = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "CANVAS", "IFRAME", "FORM", "NAV", "FOOTER"]);
  const raiz = document.querySelector("main, article, [role='main']") || document.body;
  if (!raiz) return { markdown: "", title: titulo, url, truncated: false };

  const fila = [raiz];
  let preenchido = false;
  while (fila.length) {
    const el = fila.shift();
    if (el.nodeType === Node.ELEMENT_NODE && (pular.has(el.tagName) || el.hidden)) continue;
    if (el.nodeType === Node.ELEMENT_NODE) {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const t = texto(el);
        if (t) { saida.push(`${"#".repeat(Number(tag[1]))} ${t}\n`); preenchido = true; }
        continue;
      }
      if (tag === "pre") {
        const t = el.innerText.replace(/\s+$/, "");
        if (t.trim()) { saida.push("```\n" + t + "\n```\n"); preenchido = true; }
        continue;
      }
      if (tag === "blockquote") {
        const t = texto(el);
        if (t) { saida.push(t.split("\n").map((l) => "> " + l).join("\n") + "\n"); preenchido = true; }
        continue;
      }
      if (tag === "table") {
        const linhas = [...el.rows].slice(0, 200).map((r) => [...r.cells].map((c) => texto(c).replace(/\|/g, "\\|").replace(/\n/g, " ")));
        if (linhas.length) {
          const largura = Math.max(...linhas.map((l) => l.length));
          const cab = linhas[0].concat(Array(Math.max(0, largura - linhas[0].length)).fill(""));
          saida.push("| " + cab.join(" | ") + " |");
          saida.push("| " + cab.map(() => "---").join(" | ") + " |");
          for (const l of linhas.slice(1)) {
            saida.push("| " + l.concat(Array(Math.max(0, largura - l.length)).fill("")).join(" | ") + " |");
          }
          saida.push("");
          preenchido = true;
        }
        continue;
      }
      if (tag === "ul" || tag === "ol") {
        const itens = [...el.children].filter((c) => c.tagName === "LI");
        itens.forEach((li, i) => {
          const t = inline(li).replace(/\s+/g, " ").trim();
          if (t) saida.push(`${tag === "ol" ? `${i + 1}.` : "-"} ${t}\n`);
        });
        if (itens.length) { saida.push(""); preenchido = true; }
        continue;
      }
      if (tag === "hr") { saida.push("---\n"); continue; }
      if (tag === "p" || tag === "div" || tag === "section" || tag === "article" || tag === "main") {
        // Blocos só entram como parágrafo se tiverem texto direto (evita duplicar).
        const temFilhoDeBloco = [...el.children].some((c) => /^(P|DIV|SECTION|ARTICLE|MAIN|UL|OL|TABLE|PRE|BLOCKQUOTE|H[1-6])$/.test(c.tagName));
        if (!temFilhoDeBloco) {
          const t = inline(el).replace(/[ \t]{2,}/g, " ").trim();
          if (t) { saida.push(t + "\n"); preenchido = true; }
          continue;
        }
      }
    }
    fila.push(...el.childNodes);
  }

  let markdown = saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  let truncated = false;
  if (markdown.length > LIMITE) { markdown = markdown.slice(0, LIMITE); truncated = true; }
  if (!preenchido) {
    // Fallback: páginas sem estrutura (canvas, app SPA) — usa o texto visível.
    markdown = String(document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim().slice(0, LIMITE);
  }
  return { markdown, title: titulo, url, truncated, generatedAt: new Date().toISOString() };
}

/* ---------- Buscar na página (destaca e conta) ---------- */

const MARCA_BUSCA = "mestre-find-mark";

/** Destaca todas as ocorrências do termo e devolve a contagem. */
export function findInPage(term) {
  const alvo = String(term || "").trim();
  document.querySelectorAll("mark[data-mestre-find]").forEach((m) => {
    const pai = m.parentNode;
    if (!pai) return;
    pai.replaceChild(document.createTextNode(m.textContent), m);
    pai.normalize();
  });
  if (!alvo) return { count: 0, term: "" };
  const raiz = document.querySelector("main, article, body") || document.body;
  const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim() && !/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(n.parentNode?.tagName || ""))
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  const alvos = [];
  while (walker.nextNode()) alvos.push(walker.currentNode);
  const agulha = alvo.toLowerCase();
  let count = 0;
  for (const no of alvos) {
    const texto = no.nodeValue;
    const baixo = texto.toLowerCase();
    let pos = baixo.indexOf(agulha);
    if (pos < 0) continue;
    const frag = document.createDocumentFragment();
    let cursor = 0;
    while (pos >= 0) {
      if (pos > cursor) frag.appendChild(document.createTextNode(texto.slice(cursor, pos)));
      const marca = document.createElement("mark");
      marca.dataset.mestreFind = MARCA_BUSCA;
      marca.style.cssText = "background:#ffe066;color:#111;border-radius:2px;outline:1px solid #d4a017";
      marca.textContent = texto.slice(pos, pos + alvo.length);
      frag.appendChild(marca);
      count += 1;
      cursor = pos + alvo.length;
      pos = baixo.indexOf(agulha, cursor);
    }
    if (cursor < texto.length) frag.appendChild(document.createTextNode(texto.slice(cursor)));
    no.parentNode.replaceChild(frag, no);
  }
  const primeira = document.querySelector("mark[data-mestre-find]");
  if (primeira?.scrollIntoView) primeira.scrollIntoView({ block: "center", behavior: "smooth" });
  return { count, term: alvo };
}

/** Remove os destaques da busca. */
export function clearFindHighlights() {
  let removidos = 0;
  document.querySelectorAll("mark[data-mestre-find]").forEach((m) => {
    const pai = m.parentNode;
    if (!pai) return;
    pai.replaceChild(document.createTextNode(m.textContent), m);
    pai.normalize();
    removidos += 1;
  });
  return removidos;
}

/**
 * Mundo MAIN: coleta passiva para a auditoria azul (só da aba aberta pelo usuário).
 * Lê cabeçalhos da própria página com um HEAD sem cookies e inspeciona o DOM.
 * Nunca devolve valores de cookie/storage: só nomes, tamanhos e se "parece JWT".
 */
export async function collectSecurityInfo() {
  const https = location.protocol === "https:";
  const nomesCab = ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy", "server", "x-powered-by"];
  const headers = {};
  let headersLidos = false;
  try {
    const r = await fetch(location.href, { method: "HEAD", credentials: "omit", cache: "no-store" });
    for (const n of nomesCab) { const v = r.headers.get(n); if (v) headers[n] = v.slice(0, 300); }
    headersLidos = true;
  } catch { /* página não responde a HEAD ou bloqueou */ }
  const abs = (u) => { try { return new URL(u, location.href); } catch { return null; } };
  const mista = [];
  if (https) {
    for (const el of document.querySelectorAll("script[src],img[src],link[href],iframe[src],audio[src],video[src],source[src]")) {
      const u = abs(el.getAttribute("src") || el.getAttribute("href"));
      if (u && u.protocol === "http:") mista.push(`${el.tagName.toLowerCase()} ${u.host}`);
    }
  }
  const formsSenha = [];
  for (const input of document.querySelectorAll("input[type=password]")) {
    const f = input.form;
    const acao = f ? abs(f.getAttribute("action") || location.href) : null;
    formsSenha.push({ acaoHttp: acao ? acao.protocol === "http:" : !https, autocomplete: input.getAttribute("autocomplete") || "" });
  }
  const blankSemNoopener = [...document.querySelectorAll("a[target=_blank]")]
    .filter((a) => !/\b(noopener|noreferrer)\b/i.test(a.getAttribute("rel") || "")).length;
  const scriptsTerceiros = [];
  for (const sc of document.querySelectorAll("script[src]")) {
    const u = abs(sc.getAttribute("src"));
    if (u && u.origin !== location.origin) scriptsTerceiros.push({ host: u.host, semSri: !sc.integrity });
  }
  const iframesSemSandbox = [...document.querySelectorAll("iframe")].filter((f) => !f.hasAttribute("sandbox") && abs(f.src || "about:blank")?.origin !== location.origin).length;
  const metaCsp = document.querySelector("meta[http-equiv='Content-Security-Policy' i]")?.getAttribute("content") || "";
  const lerStorage = (st) => {
    const out = [];
    try {
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i); const v = st.getItem(k) || "";
        out.push({ nome: k, tamanho: v.length, pareceJwt: /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(v) });
      }
    } catch { /* bloqueado */ }
    return out;
  };
  let cookies = "";
  try { cookies = document.cookie; } catch { /* ignore */ }
  return {
    url: location.href, https, isSecureContext: window.isSecureContext, headersLidos, headers, metaCsp,
    mista: [...new Set(mista)].slice(0, 20), formsSenha, blankSemNoopener, scriptsTerceiros: scriptsTerceiros.slice(0, 40),
    iframesSemSandbox, cookieNomes: cookies.split(";").map((c) => c.split("=")[0].trim()).filter(Boolean),
    localStorage: lerStorage(localStorage), sessionStorage: lerStorage(sessionStorage),
  };
}

/* ---------- Template clonador (roda na aba, mundo ISOLATED) ---------- */

/** Atributos que sobrevivem na simplificação do body; o resto (class, id, style, data-*, on*) sai. */
const ATRIBUTOS_TEMPLATE = new Set([
  "href", "src", "srcset", "alt", "title", "colspan", "rowspan", "type", "name", "value",
  "placeholder", "target", "rel", "action", "method", "label", "content", "for",
  "checked", "selected", "disabled", "role", "datetime", "caption",
]);

/**
 * Coleta a estrutura da página para o template clonador: body simplificado
 * (sem script/noscript/iframe, atributos reduzidos a uma lista branca, links,
 * imagens e actions com URL absoluta), folhas de estilo (link absoluto ou CSS
 * inline) e formulários resumidos. O builder puro (tools-core.js) monta o HTML.
 */
export function extractPageTemplate() {
  const simplificar = (no) => {
    const copia = no.cloneNode(true);
    copia.querySelectorAll("script, noscript, template, svg, canvas, iframe, link, style, base").forEach((e) => e.remove());
    copia.querySelectorAll("*").forEach((e) => {
      const tag = e.tagName;
      for (const atributo of [...e.attributes]) {
        const nome = atributo.name.toLowerCase();
        if (!ATRIBUTOS_TEMPLATE.has(nome) || nome.startsWith("on") || nome.startsWith("data-")) e.removeAttribute(atributo.name);
      }
      // URLs absolutas para o template funcionar independentemente do caminho
      try {
        if (tag === "A" && e.href) e.setAttribute("href", e.href);
        if (tag === "IMG" && (e.currentSrc || e.src)) e.setAttribute("src", e.currentSrc || e.src);
        if (tag === "FORM" && e.action) e.setAttribute("action", e.action);
      } catch { /* elemento quebrado: segue */ }
      for (const nome of ["href", "src", "action"]) {
        if ((e.getAttribute(nome) || "").trim().toLowerCase().startsWith("javascript:")) e.setAttribute(nome, "#");
      }
    });
    return copia;
  };
  const estilos = [];
  for (const l of [...document.querySelectorAll('link[rel~="stylesheet"][href]')].slice(0, 30)) {
    if (/^https?:/i.test(l.href)) estilos.push({ url: l.href });
  }
  for (const s of [...document.querySelectorAll("style")].slice(0, 20)) {
    const css = String(s.textContent || "").trim();
    if (css) estilos.push({ css: css.slice(0, 60000) });
  }
  const imagens = [...document.images].slice(0, 300)
    .map((i) => ({ src: i.currentSrc || i.src || "", alt: String(i.alt || "").slice(0, 120) }))
    .filter((i) => /^https?:/i.test(i.src));
  const forms = [...document.forms].slice(0, 30).map((f) => ({
    acao: f.action || "",
    metodo: String(f.method || "get"),
    campos: [...f.elements].slice(0, 50)
      .map((e) => ({ name: e.name || "", tipo: e.type || "text" }))
      .filter((c) => c.name || c.tipo),
  }));
  return {
    title: document.title,
    url: location.href,
    body: (document.body ? simplificar(document.body).outerHTML : "").slice(0, 400000),
    styles: estilos,
    images: imagens,
    forms,
    generatedAt: new Date().toISOString(),
  };
}
