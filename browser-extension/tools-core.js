/**
 * Funções puras das Ferramentas da extensão (sem chrome.*), testáveis no Node.
 * Usadas por tools.js, popup.js e background.js.
 */
import { habilidadeSalvavel } from "./chat-core.js";

export const EXTRACT_TYPES = [
  { id: "tabelas", label: "Tabelas" },
  { id: "listas", label: "Listas" },
  { id: "links", label: "Links" },
  { id: "emails", label: "E-mails" },
  { id: "telefones", label: "Telefones" },
  { id: "precos", label: "Preços" },
  { id: "titulos", label: "Títulos (h1–h6)" },
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g;
// Telefones BR e internacionais: (68) 99999-9999, +55 68 3224-0000, 0800 123 4567.
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,3}\)?[\s.-]?)?(?:9\s?)?\d{4}[\s.-]?\d{4}\b/g;
const PRICE_RE = /(?:R\$|US\$|\$|€|£)\s?\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?(?!\d)|(?:R\$|US\$|\$|€|£)\s?\d+(?:[.,]\d{2})?(?!\d)/g;

function uniq(list) {
  return [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
}

export function findEmails(text = "") {
  return uniq(String(text).match(EMAIL_RE) || []).map((e) => e.replace(/\.$/, ""));
}

export function findPhones(text = "") {
  const found = String(text).match(PHONE_RE) || [];
  return uniq(found.filter((p) => {
    const digits = p.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }));
}

export function findPrices(text = "") {
  return uniq(String(text).match(PRICE_RE) || []);
}

function csvCell(value) {
  const s = value == null ? "" : String(value);
  // Evita injeção de fórmula no Excel/Sheets.
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[";\n\r,]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

/** Converte linhas (arrays) em CSV com ; (padrão do Excel em pt-BR). */
export function toCsv(rows, sep = ";") {
  return rows.map((row) => row.map(csvCell).join(sep)).join("\r\n");
}

/**
 * Normaliza os dados brutos extraídos da página para um tipo escolhido.
 * Retorna { headers, rows } pronto para tabela/CSV.
 */
export function rowsForType(type, raw = {}) {
  const text = raw.text || "";
  switch (type) {
    case "tabelas": {
      const rows = [];
      (raw.tables || []).forEach((table, i) => {
        table.forEach((cells) => rows.push([`Tabela ${i + 1}`, ...cells]));
      });
      const width = Math.max(1, ...rows.map((r) => r.length - 1));
      return { headers: ["tabela", ...Array.from({ length: width }, (_, i) => `col${i + 1}`)], rows };
    }
    case "listas": {
      const rows = [];
      (raw.lists || []).forEach((items, i) => items.forEach((item) => rows.push([`Lista ${i + 1}`, item])));
      return { headers: ["lista", "item"], rows };
    }
    case "links":
      return { headers: ["texto", "url"], rows: (raw.links || []).map((l) => [l.text, l.href]) };
    case "emails":
      return { headers: ["email"], rows: uniq([...(raw.mailtos || []), ...findEmails(text)]).map((e) => [e]) };
    case "telefones":
      return { headers: ["telefone"], rows: uniq([...(raw.tels || []), ...findPhones(text)]).map((t) => [t]) };
    case "precos":
      return { headers: ["preco"], rows: findPrices(text).map((p) => [p]) };
    case "titulos":
      return { headers: ["nivel", "titulo"], rows: (raw.headings || []).map((h) => [h.level, h.text]) };
    default:
      throw new Error(`Tipo de extração inválido: ${type}`);
  }
}

export function rowsToObjects({ headers, rows }) {
  return rows.map((row) => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ""])));
}

/** Tenta interpretar o texto como JSON. Retorna { ok, value, error }. */
export function tryParseJson(text) {
  const s = String(text ?? "").trim();
  if (!s || !/^[[{"]|^(true|false|null|-?\d)/.test(s)) return { ok: false, error: "Não parece JSON." };
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export function formatJson(value, indent = 2) {
  return JSON.stringify(value, null, indent);
}

/**
 * Roteia o contexto da página para gerar habilidades: usa o JSON puro quando
 * a página é JSON; caso contrário, o documento Markdown informado. Pura e testável.
 */
export function escolherContextoHabilidade(raw = {}, { markdownDoc = "" } = {}) {
  const texto = String(raw.text || "");
  const pareceJson = /json/i.test(raw.contentType || "") || /^\s*[[{]/.test(texto);
  const parsed = pareceJson && texto ? tryParseJson(texto) : null;
  if (parsed?.ok) {
    return { ok: true, formato: "json", contexto: formatJson(parsed.value), motivo: "a página é um JSON válido" };
  }
  const doc = String(markdownDoc || "").trim();
  if (doc) {
    return { ok: true, formato: "markdown", contexto: doc, motivo: "conteúdo convertido em Markdown" };
  }
  if (parsed) {
    return { ok: false, formato: "", contexto: "", motivo: `a página parece JSON, mas é inválido (${parsed.error})` };
  }
  return { ok: false, formato: "", contexto: "", motivo: "não consegui extrair conteúdo desta página" };
}

/** SKILL.md de uma habilidade (para baixar/backup local, formato de agente). */
export function habilidadeMarkdown(habilidade, { url = "", criadoEm = "" } = {}) {
  const h = habilidadeSalvavel(habilidade) || {};
  return [
    "---",
    `name: ${h.nome || "sem nome"}`,
    `description: ${String(h.descricao || "").replace(/\n/g, " ")}`,
    `source: ${h.origem || url || ""}`,
    `created: ${criadoEm || new Date().toISOString()}`,
    "---",
    "",
    `# ${h.nome || "Habilidade"}`,
    "",
    String(h.descricao || ""),
    "",
    "## Entrada necessária",
    "",
    String(h.entrada || "—"),
    "",
    "## Passos",
    "",
    String(h.exemplo || "—"),
    "",
  ].join("\n");
}

/** Linhas (1-based) do JSON formatado que contêm o termo (sem diferenciar maiúsculas). */
export function searchLines(pretty, term) {
  const t = String(term || "").toLowerCase();
  if (!t) return [];
  return String(pretty).split("\n").flatMap((line, i) => (line.toLowerCase().includes(t) ? [i + 1] : []));
}

/** Resumo em JSON da página a partir dos dados brutos. */
export function buildPageSummary(raw = {}) {
  const text = raw.text || "";
  return {
    titulo: raw.title || "",
    url: raw.url || "",
    idioma: raw.lang || "",
    meta: raw.meta || {},
    cabecalhos: (raw.headings || []).slice(0, 50),
    contagem: {
      links: (raw.links || []).length,
      tabelas: (raw.tables || []).length,
      listas: (raw.lists || []).length,
      imagens: raw.images || 0,
      palavras: text ? text.split(/\s+/).filter(Boolean).length : 0,
    },
    extraidos: {
      emails: rowsForType("emails", raw).rows.map((r) => r[0]).slice(0, 50),
      telefones: rowsForType("telefones", raw).rows.map((r) => r[0]).slice(0, 50),
      precos: findPrices(text).slice(0, 50),
    },
    geradoEm: raw.generatedAt || new Date().toISOString(),
  };
}

/** Prompt curto para mandar o resumo à IA local do Mestre. */
export function summaryPrompt(summary, maxChars = 6000) {
  const body = formatJson(summary).slice(0, maxChars);
  return `Analise este resumo em JSON de uma página web. Diga do que se trata, os pontos principais e ações úteis (automação, organização ou manutenção), em pt-BR:\n\n${body}`;
}

/* ---------- Design ---------- */

export const THEMES = {
  nenhum: { label: "Original", css: "" },
  claro: {
    label: "Claro",
    css: `html{filter:none!important;background:#fff!important}
body,body *{background-color:transparent!important;color:#111!important;border-color:#cfd3da!important}
body{background:#fff!important}
a,a *{color:#0b5cad!important}
button,input,select,textarea{background:#f4f5f7!important;color:#111!important;border:1px solid #cfd3da!important}
::selection{background:#b9d9ff;color:#001018}`,
  },
  escuro: {
    label: "Escuro",
    css: `html{filter:invert(.92) hue-rotate(180deg)!important;background:#111!important}
img,video,picture,canvas,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}`,
  },
  preto: {
    label: "Preto",
    css: `html{background:#000!important}
body,body *{background-color:#000!important;color:#d7dde5!important;border-color:#2b2f36!important}
a,a *{color:#7cb8ff!important}
h1,h2,h3,h4,h5,h6{color:#fff!important}
button,input,select,textarea{background:#0b0c0f!important;color:#d7dde5!important;border:1px solid #2b2f36!important}
::selection{background:#2d6cdf;color:#fff}`,
  },
  branco: {
    label: "Branco puro",
    css: `html{background:#fff!important}
body,body *{background-color:#fff!important;color:#000!important;border-color:#d0d0d0!important;box-shadow:none!important}
a,a *{color:#0b3fa8!important;text-decoration:underline!important}
::selection{background:#cfe3ff;color:#000}`,
  },
  sistema: {
    label: "Sistema (claro/escuro)",
    css: `html,body{background:#fff!important;color:#111!important}
body *{background-color:transparent!important;color:inherit!important;border-color:#cfd3da!important}
a,a *{color:#0b5cad!important}
button,input,select,textarea{background:#f4f5f7!important;color:#111!important;border:1px solid #cfd3da!important}
@media (prefers-color-scheme: dark){
  html,body{background:#0f1115!important;color:#e6edf3!important}
  body *{background-color:transparent!important;color:inherit!important;border-color:#2b2f36!important}
  a,a *{color:#6cb6ff!important}
  button,input,select,textarea{background:#161b22!important;color:#e6edf3!important;border:1px solid #2b2f36!important}
}`,
  },
  jarvis: {
    label: "Neon ciano (JARVIS)",
    css: `html,body{background:#05080d!important;color:#cfefff!important}
body *{background-color:transparent!important;color:inherit!important;border-color:#0e3a4a!important}
a,a *{color:#00e5ff!important;text-shadow:0 0 6px rgba(0,229,255,.55)}
h1,h2,h3,h4,h5,h6{color:#7ff6ff!important;text-shadow:0 0 8px rgba(0,229,255,.6)}
button,input,select,textarea{background:#0a1520!important;color:#cfefff!important;border:1px solid #00b8d4!important}
::selection{background:#00e5ff;color:#001018}`,
  },
  leitura: {
    label: "Leitura limpa",
    css: `html,body{background:#fbf8f1!important;color:#222!important}
body{font-family:Georgia,"Times New Roman",serif!important;line-height:1.7!important}
body *{background-color:transparent!important;box-shadow:none!important}
p,li{color:#222!important}
a{color:#0b5cad!important}`,
  },
  contraste: {
    label: "Alto contraste",
    css: `html,body{background:#000!important;color:#fff!important}
body *{background-color:#000!important;color:#fff!important;border-color:#fff!important}
a,a *{color:#ff0!important;text-decoration:underline!important}
img{filter:contrast(1.2)}
:focus{outline:3px solid #0ff!important}`,
  },
};

export const AD_SELECTORS = [
  "[id^='google_ads']", "[id*='-ad-']", "[class*='adsbygoogle']", "ins.adsbygoogle", "iframe[src*='doubleclick']",
  "iframe[src*='googlesyndication']", "[class*='ad-banner']", "[class*='advert']", "[aria-label='Publicidade']",
  "[aria-label='Advertisement']", "[class*='cookie-banner']", "[id*='cookie-banner']", "[class*='newsletter-popup']",
  "[class*='sticky-ad']", "[data-ad]", "[data-ad-slot]",
];

export const DEFAULT_DESIGN = { theme: "nenhum", fontScale: 100, maxWidth: 0, hideAds: false, corFundo: "", corTexto: "", corLink: "" };

const COR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Aceita só hex (#abc ou #aabbcc). Qualquer outra coisa volta vazio. */
function sanitizarCor(valor) {
  const cor = String(valor || "").trim();
  if (!COR_RE.test(cor)) return "";
  return cor.length === 4 ? "#" + [...cor.slice(1)].map((c) => c + c).join("").toLowerCase() : cor.toLowerCase();
}

export function normalizeDesign(prefs = {}) {
  const theme = Object.hasOwn(THEMES, prefs.theme) ? prefs.theme : "nenhum";
  const fontScale = Math.min(200, Math.max(70, Math.round(Number(prefs.fontScale) || 100)));
  const mw = Math.round(Number(prefs.maxWidth) || 0);
  const maxWidth = mw <= 0 ? 0 : Math.min(2000, Math.max(480, mw));
  return {
    theme, fontScale, maxWidth, hideAds: prefs.hideAds === true,
    corFundo: sanitizarCor(prefs.corFundo), corTexto: sanitizarCor(prefs.corTexto), corLink: sanitizarCor(prefs.corLink),
  };
}

export function isDefaultDesign(prefs) {
  const p = normalizeDesign(prefs);
  return p.theme === "nenhum" && p.fontScale === 100 && p.maxWidth === 0 && !p.hideAds && !p.corFundo && !p.corTexto && !p.corLink;
}

/** CSS das cores personalizadas do editor de design (fundo, texto e links; vem por cima do tema). */
export function coresDesignCss(prefs = {}) {
  const p = normalizeDesign(prefs);
  if (!p.corFundo && !p.corTexto && !p.corLink) return "";
  const partes = [];
  if (p.corFundo) partes.push(`html{background:${p.corFundo}!important}`);
  if (p.corTexto) partes.push(`body,body *{color:${p.corTexto}!important}`);
  if (p.corFundo && p.corTexto) partes.push("body *{background-color:transparent!important}");
  if (p.corLink) partes.push(`a,a *{color:${p.corLink}!important}`);
  return partes.join("\n");
}

/** Gera o CSS (só CSS, nada de script) para o design escolhido. */
export function buildThemeCss(prefs) {
  const p = normalizeDesign(prefs);
  const parts = [];
  if (THEMES[p.theme].css) parts.push(THEMES[p.theme].css);
  if (p.fontScale !== 100) parts.push(`body{zoom:${p.fontScale / 100}!important}`);
  if (p.maxWidth) parts.push(`body{max-width:${p.maxWidth}px!important;margin-left:auto!important;margin-right:auto!important}`);
  if (p.hideAds) parts.push(`${AD_SELECTORS.join(",")}{display:none!important}`);
  const cores = coresDesignCss(p);
  if (cores) parts.push(cores);
  return parts.join("\n");
}

/** Chave por site (origem http/https). Retorna null para páginas internas. */
export function siteKey(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

export function canScriptUrl(url = "") {
  if (!/^(https?|file):/i.test(url)) return false;
  return !/^https:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com|microsoftedge\.microsoft\.com\/addons|addons\.mozilla\.org)/i.test(url);
}

/* ---------- Modo dev ---------- */

const SENSITIVE_NAME_RE = /(token|auth|sess|secret|senha|pass|jwt|key|sid|csrf|xsrf|bearer|cred)/i;

/** Só nomes de cookies (nunca valores); marca os que parecem sensíveis. */
export function summarizeCookies(cookieString = "") {
  const names = String(cookieString).split(";").map((c) => c.split("=")[0].trim()).filter(Boolean);
  const unique = uniq(names);
  return {
    total: unique.length,
    nomes: unique.map((n) => (SENSITIVE_NAME_RE.test(n) ? `${n} (sensível)` : n)),
    observacao: "Cookies HttpOnly não aparecem para scripts da página.",
  };
}

export function summarizeStorageEntries(entries = []) {
  let bytes = 0;
  const nomes = [];
  for (const [key, size] of entries) {
    nomes.push(key);
    bytes += (String(key).length + Number(size || 0)) * 2;
  }
  return { total: nomes.length, nomes: nomes.slice(0, 100), tamanhoAproxKB: Math.round(bytes / 102.4) / 10 };
}

export function extensionsPageUrl(userAgent = "") {
  if (/Edg\//.test(userAgent)) return "edge://extensions";
  if (/Firefox\//.test(userAgent)) return "about:addons";
  return "chrome://extensions";
}

/* ---------- Apps ---------- */

export function formatNoteText(title, url, selection = "") {
  const t = String(title || "(sem título)").trim();
  const lines = [`📄 ${t}`, String(url || "").trim()];
  if (selection && String(selection).trim()) lines.push("", `> ${String(selection).trim().slice(0, 2000)}`);
  lines.push("", `Salvo pelo Mestre do PC em ${new Date().toLocaleString("pt-BR")}`);
  return lines.join("\n");
}

export function safeFileName(base, ext) {
  const clean = String(base || "pagina").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "pagina";
  return `${clean}.${ext}`;
}

export const TOOL_VIEWS = ["pesquisa", "extrair", "markdown", "json", "favoritos", "habilidades", "agente", "memoria", "design", "template", "tradutor", "dev", "apps", "seguranca", "admin"];

/* ---------- Favoritos (chave chrome.storage.local "mestreFavoritos") ---------- */

export const CHAVE_FAVORITOS = "mestreFavoritos";

/**
 * Normaliza itens da chave mestreFavoritos (mesma forma usada pelo menu de
 * contexto no background): { id: "fav-<ts36>", url, titulo, categoria, criadoEm }.
 * Descarta entradas sem url http(s) e gera id/criadoEm faltantes. Pura.
 */
export function normalizarFavoritos(lista = []) {
  if (!Array.isArray(lista)) return [];
  const saida = [];
  for (const item of lista) {
    if (!item || typeof item !== "object") continue;
    const url = String(item.url || "").trim();
    if (!/^https?:\/\//i.test(url)) continue;
    let titulo = String(item.titulo || "").trim();
    if (!titulo) { try { titulo = new URL(url).hostname; } catch { titulo = "Página"; } }
    const bruto = String(item.criadoEm || "");
    const criadoEm = !Number.isNaN(Date.parse(bruto)) && /^\d{4}-\d{2}-\d{2}T/.test(bruto) ? bruto : new Date().toISOString();
    const id = /^fav-[0-9a-z]+$/.test(String(item.id || "")) ? item.id : `fav-${Date.now().toString(36)}`;
    saida.push({ id, url, titulo, categoria: String(item.categoria || "").trim(), criadoEm });
  }
  return saida;
}

/** Favoritos mais recentes primeiro; empate resolvido pelo id. Pura. */
export function ordenarFavoritos(lista = []) {
  return [...lista].sort((a, b) =>
    (a.criadoEm < b.criadoEm ? 1 : a.criadoEm > b.criadoEm ? -1 : String(a.id).localeCompare(String(b.id))));
}

/** Filtro por texto (casa com categoria, título e URL). Pura. */
export function filtrarFavoritos(lista = [], termo = "") {
  const t = String(termo || "").trim().toLowerCase();
  if (!t) return lista;
  return lista.filter((f) => `${f.categoria || ""} ${f.titulo} ${f.url}`.toLowerCase().includes(t));
}

/* ---------- Template clonador ---------- */

function escapeHtml(texto = "") {
  return String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Rede de segurança do builder: remove scripts, handlers on*, javascript: e CSS/link/base que já vieram limpos. */
function limparTemplateHtml(html = "") {
  let h = String(html || "");
  h = h.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  h = h.replace(/<script\b[^>]*\/?>/gi, "");
  h = h.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  h = h.replace(/(href|src|action)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  h = h.replace(/<link\b[^>]*>/gi, "");
  h = h.replace(/<base\b[^>]*>/gi, "");
  h = h.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
  return h.trim();
}

/**
 * Monta um template HTML autônomo a partir da coleta de extractPageTemplate
 * (page-scripts.js): body simplificado, CSS das folhas (link com URL absoluta
 * ou <style> inline), formulários resumidos em comentário e <base> com a URL
 * da página. O collector já entrega links/imagens com caminhos absolutos.
 * Pura e testável.
 */
export function construirTemplate(dados = {}) {
  const titulo = escapeHtml(String(dados.title || "Página sem título").trim());
  const paginaUrl = escapeHtml(String(dados.url || "").trim());
  const estilos = [];
  for (const e of Array.isArray(dados.styles) ? dados.styles : []) {
    if (!e) continue;
    const url = String(e.url || "").trim();
    const css = String(e.css || "").slice(0, 60000);
    if (/^https?:\/\//i.test(url)) estilos.push(`<link rel="stylesheet" href="${escapeHtml(url)}" />`);
    else if (css) estilos.push(`<style>\n${css}\n</style>`);
  }
  const formularios = (Array.isArray(dados.forms) ? dados.forms : []).filter(Boolean);
  const resumoForms = formularios.map((f, i) => {
    const campos = (f.campos || []).map((c) => `${c.name || "(sem nome)"} (${c.tipo || "text"})`).join(", ");
    return `<!-- Formulário ${i + 1}: ${String(f.metodo || "GET").toUpperCase()} ${escapeHtml(String(f.acao || "(sem action)"))} Campos: ${campos || "nenhum"} -->`;
  });
  const corpo = limparTemplateHtml(String(dados.body || "").slice(0, 400000)) || "<!-- corpo vazio -->";
  return [
    "<!doctype html>",
    '<html lang="pt-BR">',
    "<head>",
    '<meta charset="utf-8" />',
    `<meta name="generator" content="Mestre do PC — template clonador" />`,
    `<title>${titulo}</title>`,
    paginaUrl ? `<base href="${paginaUrl}" />` : "",
    ...(estilos.length ? estilos : ["<!-- Sem CSS detectado -->"]),
    "</head>",
    "<body>",
    corpo,
    ...(resumoForms.length ? ["", ...resumoForms] : []),
    "</body>",
    "</html>",
  ].join("\n");
}

/* ---------- Administração (operações do launcher) ---------- */

/**
 * Catálogo fixo das operações de administração. Cada id existe em
 * v10/allowed-operations.json (categoria "Administração"); a extensão nunca
 * manda comando livre. classe: leitura | execucao | destrutiva.
 * confirmacao: nenhuma | simples | dupla (dupla = digitar a palavra).
 */
export const ADMIN_OPS = [
  { id: "admin_reiniciar_mestre", grupo: "Mestre", titulo: "Reiniciar o Mestre do PC", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Abre uma janela de administrador (UAC) que encerra o launcher travado na porta 7777, sobe de novo pela tarefa MestreDoPC_Admin_Launcher e confere o /ping." },
  { id: "admin_limpar_temp_sem_lixeira", grupo: "Limpeza", titulo: "Limpar TEMP seguro (arquivos com mais de 24 h)", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC): apaga só arquivos e pastas com mais de 24 h em %TEMP% e C:\\Windows\\Temp. NÃO toca na Lixeira nem em arquivos pessoais." },
  { id: "admin_criar_ponto_restauracao", grupo: "Sistema", titulo: "Criar ponto de restauração", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Abre uma janela de administrador (UAC) e cria um ponto de restauração do Windows no C:. Não apaga nada." },
  { id: "admin_turbo_admin", grupo: "Sistema", titulo: "Turbo admin (Temp do Windows, DISM, Windows Update, retrim)", classe: "destrutiva", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC): cria ponto de restauração, apaga arquivos de C:\\Windows\\Temp com mais de 24 h, limpa componentes do Windows Update (DISM) e o cache de download do Windows Update, e faz retrim do SSD C:. Não mexe na Lixeira nem em arquivos pessoais." },
  { id: "admin_sfc_verificar", grupo: "Reparo do Windows", titulo: "SFC: só verificar", classe: "leitura", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com sfc /verifyonly: procura arquivos do sistema corrompidos sem consertar." },
  { id: "admin_sfc_reparar", grupo: "Reparo do Windows", titulo: "SFC: verificar e reparar", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com sfc /scannow: verifica e substitui arquivos do sistema corrompidos. Leva de 10 a 30 min." },
  { id: "admin_dism_verificar", grupo: "Reparo do Windows", titulo: "DISM: só verificar a imagem", classe: "leitura", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com DISM /CheckHealth e /ScanHealth: verifica a imagem do Windows sem consertar." },
  { id: "admin_dism_reparar", grupo: "Reparo do Windows", titulo: "DISM: reparar a imagem (RestoreHealth)", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com DISM /Online /Cleanup-Image /RestoreHealth: baixa e repõe componentes do Windows. Precisa de internet." },
  { id: "admin_winget_listar", grupo: "Atualizações", titulo: "Listar atualizações (winget)", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Mostra os apps com versão nova no winget. Não instala nada." },
  { id: "admin_winget_atualizar_tudo", grupo: "Atualizações", titulo: "Atualizar todos os apps (winget)", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com winget upgrade --all. Pode fechar e reabrir apps que estiverem sendo atualizados." },
  { id: "admin_reiniciar_ollama", grupo: "Serviços", titulo: "Reiniciar o Ollama", classe: "execucao", elevado: false, confirmacao: "simples",
    descricao: "Fecha o Ollama e abre de novo como usuário normal. Descarrega os modelos da memória." },
  { id: "admin_reiniciar_spooler", grupo: "Serviços", titulo: "Reiniciar o spooler de impressão", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) que reinicia o serviço Spooler. Trabalhos de impressão presos podem ser perdidos." },
  { id: "admin_reiniciar_explorer", grupo: "Serviços", titulo: "Reiniciar o Windows Explorer (barra travada)", classe: "execucao", elevado: false, confirmacao: "simples",
    descricao: "Fecha e reabre o explorer.exe. A barra de tarefas e janelas do Explorador de Arquivos piscam; programas abertos não fecham. Roda sem UAC." },
  { id: "admin_flush_dns", grupo: "Serviços", titulo: "Limpar cache DNS", classe: "execucao", elevado: false, confirmacao: "simples",
    descricao: "Roda ipconfig /flushdns. A internet não cai." },
  { id: "admin_renovar_rede", grupo: "Serviços", titulo: "Rede: limpar DNS e renovar IP", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com ipconfig /flushdns, /release e /renew. A internet cai por alguns segundos." },
  { id: "admin_abrir_gerenciador_tarefas", grupo: "Ferramentas do Windows", titulo: "Abrir Gerenciador de Tarefas", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Abre o Gerenciador de Tarefas." },
  { id: "admin_abrir_servicos", grupo: "Ferramentas do Windows", titulo: "Abrir Serviços", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Abre services.msc." },
  { id: "admin_abrir_eventos", grupo: "Ferramentas do Windows", titulo: "Abrir Visualizador de Eventos", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Abre eventvwr.msc." },
  { id: "admin_abrir_disco", grupo: "Ferramentas do Windows", titulo: "Abrir Gerenciamento de Disco", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Abre diskmgmt.msc (só abre; nada é formatado)." },
  { id: "admin_apps_inicializacao", grupo: "Segurança", titulo: "Ver apps de inicialização", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Lista o que abre com o Windows (Run do usuário e da máquina, pasta Inicializar e itens desativados). Não muda nada." },
  { id: "admin_defender_status", grupo: "Segurança", titulo: "Status do Microsoft Defender", classe: "leitura", elevado: false, confirmacao: "nenhuma",
    descricao: "Mostra proteção em tempo real, assinaturas e última verificação." },
  { id: "admin_defender_verificacao_rapida", grupo: "Segurança", titulo: "Defender: verificação rápida", classe: "execucao", elevado: true, confirmacao: "simples",
    descricao: "Janela de administrador (UAC) com Start-MpScan -ScanType QuickScan. Leva alguns minutos." },
  { id: "admin_reiniciar_pc", grupo: "Energia", titulo: "Reiniciar o PC (em 60 s)", classe: "destrutiva", elevado: false, confirmacao: "dupla", palavra: "REINICIAR",
    descricao: "Agenda o reinício em 60 segundos (shutdown /r /t 60). Salve seus trabalhos. Dá para cancelar com 'Cancelar reinício/desligamento'." },
  { id: "admin_desligar_pc", grupo: "Energia", titulo: "Desligar o PC (em 60 s)", classe: "destrutiva", elevado: false, confirmacao: "dupla", palavra: "DESLIGAR",
    descricao: "Agenda o desligamento em 60 segundos (shutdown /s /t 60). Salve seus trabalhos. Dá para cancelar com 'Cancelar reinício/desligamento'." },
  { id: "admin_suspender_pc", grupo: "Energia", titulo: "Suspender o PC", classe: "execucao", elevado: false, confirmacao: "simples",
    descricao: "Coloca o PC em suspensão. Volta com o teclado, mouse ou botão de ligar. Roda sem UAC." },
  { id: "admin_hibernar_pc", grupo: "Energia", titulo: "Hibernar o PC", classe: "execucao", elevado: false, confirmacao: "simples",
    descricao: "Hiberna o PC (salva a sessão no disco e desliga). Só funciona se a hibernação estiver ativada. Roda sem UAC." },
  { id: "admin_cancelar_desligamento", grupo: "Energia", titulo: "Cancelar reinício/desligamento", classe: "execucao", elevado: false, confirmacao: "nenhuma",
    descricao: "Roda shutdown /a e cancela um reinício ou desligamento agendado." },
];

export const ADMIN_CLASS_LABEL = { leitura: "Leitura", execucao: "Execução", destrutiva: "Destrutiva" };

/**
 * Consultas de diagnóstico somente-leitura (seção "Informações rápidas").
 * Ficam separadas de ADMIN_OPS: são leitura pura, sem UAC e sem confirmação,
 * e usam os ids originais do catálogo (não levam prefixo admin_).
 */
export const INFO_OPS = [
  { id: "relatorio_rapido_do_pc", icone: "🖥️", titulo: "Relatório do PC",
    descricao: "Mostra Windows, uptime, RAM, disco C, top 10 processos por RAM e status da internet." },
  { id: "temperatura_sistema", icone: "🌡️", titulo: "Temperatura do sistema",
    descricao: "Tenta ler a temperatura do hardware via ACPI/WMI. Nem todo computador expõe o sensor (mostra aviso)." },
  { id: "espaco_disco", icone: "💾", titulo: "Espaço em disco",
    descricao: "Mostra total, livre e porcentagem livre de cada disco fixo." },
  { id: "tempo_ultimo_boot", icone: "⏱️", titulo: "Uptime / último boot",
    descricao: "Mostra quando o computador foi ligado pela última vez e há quanto tempo está ligado." },
];

export function findAdminOp(id) {
  return ADMIN_OPS.find((op) => op.id === id) || null;
}

/** true quando a operação precisa de confirmação (espelha destructive no catálogo/MCP). */
export function adminNeedsConfirmation(op) {
  return Boolean(op) && op.confirmacao !== "nenhuma";
}

/**
 * Valida a confirmação digitada no painel. Simples: marcar a caixa.
 * Dupla: caixa marcada + palavra exata (ex.: REINICIAR).
 */
export function adminConfirmationOk(op, { checked = false, typed = "" } = {}) {
  if (!op) return false;
  if (op.confirmacao === "nenhuma") return true;
  if (!checked) return false;
  if (op.confirmacao === "dupla") return String(typed).trim().toUpperCase() === op.palavra;
  return true;
}

/* ---------- Pesquisa: motores e URLs ---------- */

export const SEARCH_ENGINES = {
  google: { label: "Google", url: "https://www.google.com/search?q=" },
  duck: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=" },
  startpage: { label: "Startpage", url: "https://www.startpage.com/sp/search?query=" },
};

/** URL de busca para o motor escolhido. Nunca devolve URL com esquema estranho. */
export function searchEngineUrl(engine, query) {
  const alvo = Object.hasOwn(SEARCH_ENGINES, engine) ? engine : "duck";
  const termo = String(query || "").trim();
  if (!termo) return "";
  return SEARCH_ENGINES[alvo].url + encodeURIComponent(termo);
}

/* ---------- Markdown completo da página ---------- */

/**
 * Monta o documento Markdown final: front-matter simples + corpo.
 * O corpo já vem convertido da página (page-scripts.js).
 */
export function buildMarkdownDocument({ title = "", url = "", body = "", generatedAt = "" } = {}) {
  const data = generatedAt || new Date().toISOString();
  const linhas = [
    `# ${String(title || "Página sem título").trim()}`,
    "",
    `> Fonte: ${String(url || "").trim() || "(desconhecida)"}`,
    `> Extraído em: ${data}`,
    "",
    String(body || "").trim(),
    "",
  ];
  return linhas.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Nome de arquivo .md seguro a partir do título. */
export function markdownFileName(title = "", url = "") {
  const base = String(title || "").trim() || (() => {
    try { return new URL(url).hostname; } catch { return "pagina"; }
  })();
  const slug = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${slug || "pagina"}.md`;
}


/* ---------- VirusTotal: veredito e detecções ---------- */

export const VT_LABELS = {
  malicious: "Malicioso",
  suspicious: "Suspeito",
  harmless: "Limpo",
  undetected: "Não detectado",
  timeout: "Análise pendente",
};

/**
 * Resume `data.attributes` de /urls/{id} em um veredito estável.
 * Puro: não faz rede, facilita teste.
 */
export function vtVerdict(attributes = {}) {
  const stats = attributes.last_analysis_stats || {};
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const malicious = num(stats.malicious);
  const suspicious = num(stats.suspicious);
  const harmless = num(stats.harmless);
  const undetected = num(stats.undetected);
  const timeout = num(stats.timeout);
  const total = malicious + suspicious + harmless + undetected + timeout;
  let verdict = "undetected";
  if (malicious > 0) verdict = "malicious";
  else if (suspicious > 0) verdict = "suspicious";
  else if (harmless > 0) verdict = "harmless";
  else if (timeout > 0 && total > 0) verdict = "timeout";
  return {
    verdict,
    label: VT_LABELS[verdict],
    stats: { malicious, suspicious, harmless, undetected, timeout, total },
    ratio: total ? `${malicious + suspicious}/${total}` : "0/0",
    reputation: Number.isFinite(Number(attributes.reputation)) ? Number(attributes.reputation) : null,
    finalUrl: attributes.last_final_url || attributes.url || "",
    title: attributes.title || "",
    lastAnalysis: attributes.last_analysis_date
      ? new Date(attributes.last_analysis_date * 1000).toISOString()
      : "",
  };
}

/** Motores que detectaram algo, ordenados por categoria (malicioso primeiro). */
export function vtDetections(analysisResults = {}, limit = 12) {
  const itens = [];
  for (const [motor, info] of Object.entries(analysisResults || {})) {
    const categoria = info?.category;
    if (categoria !== "malicious" && categoria !== "suspicious") continue;
    itens.push({ engine: String(motor).slice(0, 40), category: categoria, result: String(info?.result || "").slice(0, 60) });
  }
  itens.sort((a, b) => (a.category === b.category ? a.engine.localeCompare(b.engine) : a.category === "malicious" ? -1 : 1));
  return itens.slice(0, Math.max(1, limit));
}

/** URL do relatório público no VirusTotal (sem chave). */
export function vtGuiUrl(url = "") {
  try {
    const alvo = new URL(String(url));
    if (alvo.protocol !== "http:" && alvo.protocol !== "https:") return "";
    return `https://www.virustotal.com/gui/url/${vtUrlId(alvo.href)}`;
  } catch {
    return "";
  }
}

/** Id do VirusTotal para URL: base64url sem padding (URL normalizada, como o VT faz). */
export function vtUrlId(url = "") {
  const texto = String(url || "").trim();
  if (!texto) return "";
  // Normaliza (https://a.com -> https://a.com/) para API e GUI usarem o mesmo id.
  let alvo = texto;
  try {
    const u = new URL(texto);
    if (u.protocol === "http:" || u.protocol === "https:") alvo = u.href;
  } catch { /* mantem o texto original */ }
  const bytes = new TextEncoder().encode(alvo);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = typeof btoa === "function" ? btoa(bin) : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Valida URL http(s) para análise (recusa javascript:, data:, file:...). */
export function isAnalyzableUrl(url = "") {
  try {
    const u = new URL(String(url));
    return (u.protocol === "http:" || u.protocol === "https:") && Boolean(u.hostname);
  } catch {
    return false;
  }
}

const SEV_ORDEM = { alta: 0, media: 1, baixa: 2, info: 3 };
const NOME_SEGREDO_RE = /(token|jwt|secret|api[_-]?key|apikey|bearer|credential|passw|senha|auth)/i;

/**
 * Auditoria azul passiva de uma página (dados de collectSecurityInfo).
 * Só aponta o que o dono da página deve corrigir; não testa nem ataca nada.
 * Devolve [{ id, severidade: alta|media|baixa|info, titulo, detalhe, correcao }].
 */
export function auditarSegurancaPagina(info = {}) {
  const f = [];
  const add = (id, severidade, titulo, detalhe, correcao) => f.push({ id, severidade, titulo, detalhe, correcao });
  const h = info.headers || {};
  const https = info.https === true;
  const csp = h["content-security-policy"] || info.metaCsp || "";
  if (!https) add("sem-https", "alta", "Página sem HTTPS", "O tráfego pode ser lido ou alterado na rede.", "Sirva o site só por HTTPS e redirecione http para https.");
  if (info.headersLidos) {
    if (https && !h["strict-transport-security"]) add("sem-hsts", "media", "Sem HSTS", "O navegador aceita voltar para http.", "Envie Strict-Transport-Security: max-age=31536000; includeSubDomains.");
    if (!csp) add("sem-csp", "media", "Sem Content-Security-Policy", "Qualquer script injetado roda sem restrição.", "Defina uma CSP começando por default-src 'self'.");
    else if (/'unsafe-inline'|'unsafe-eval'/.test(csp) && /script-src|default-src/.test(csp)) add("csp-fraca", "media", "CSP permite unsafe-inline/unsafe-eval", "Isso reduz muito a proteção contra XSS.", "Troque por nonces ou hashes nos scripts.");
    if (!h["x-frame-options"] && !/frame-ancestors/.test(csp)) add("sem-clickjacking", "media", "Sem proteção contra clickjacking", "A página pode ser embutida em outro site.", "Use X-Frame-Options: DENY ou CSP frame-ancestors 'none'.");
    if (!/nosniff/i.test(h["x-content-type-options"] || "")) add("sem-nosniff", "baixa", "Sem X-Content-Type-Options: nosniff", "O navegador pode adivinhar o tipo dos arquivos.", "Envie X-Content-Type-Options: nosniff.");
    if (!h["referrer-policy"]) add("sem-referrer", "baixa", "Sem Referrer-Policy", "URLs completas podem vazar para outros sites.", "Use Referrer-Policy: strict-origin-when-cross-origin.");
    if (h["x-powered-by"]) add("x-powered-by", "info", "Cabeçalho X-Powered-By visível", `Revela a tecnologia (${String(h["x-powered-by"]).slice(0, 60)}).`, "Remova o cabeçalho no servidor.");
  } else {
    add("cabecalhos-nao-lidos", "info", "Cabeçalhos não puderam ser lidos", "O servidor não respondeu ao HEAD da própria página.", "Confira os cabeçalhos com a aba Rede do DevTools.");
  }
  if (https && (info.mista || []).length) add("conteudo-misto", "alta", `Conteúdo misto (${info.mista.length})`, `Recursos http numa página https: ${info.mista.slice(0, 5).join(", ")}.`, "Troque esses recursos por https.");
  const senhaHttp = (info.formsSenha || []).filter((x) => x.acaoHttp).length;
  if (senhaHttp) add("senha-em-http", "alta", "Campo de senha enviado por http", `${senhaHttp} formulário(s) de senha sem HTTPS.`, "Envie o formulário por https.");
  const semSri = (info.scriptsTerceiros || []).filter((s) => s.semSri);
  if (semSri.length) add("script-sem-sri", "media", `Scripts de terceiros sem SRI (${semSri.length})`, `Hosts: ${[...new Set(semSri.map((s) => s.host))].slice(0, 6).join(", ")}.`, "Adicione integrity + crossorigin ou hospede o arquivo.");
  if ((info.iframesSemSandbox || 0) > 0) add("iframe-sem-sandbox", "baixa", `iframes externos sem sandbox (${info.iframesSemSandbox})`, "Conteúdo de terceiros roda com poderes demais.", "Adicione o atributo sandbox com só o necessário.");
  if ((info.blankSemNoopener || 0) > 0) add("blank-sem-noopener", "baixa", `Links target=_blank sem rel=noopener (${info.blankSemNoopener})`, "Navegadores atuais já isolam, mas versões antigas não.", "Use rel=\"noopener noreferrer\".");
  f.push(...auditarArmazenamento(info));
  return f.sort((a, b) => SEV_ORDEM[a.severidade] - SEV_ORDEM[b.severidade]);
}

/** Cookies e storage: só nomes e tamanhos; nunca valores. */
export function auditarArmazenamento(info = {}) {
  const f = [];
  const jwts = [...(info.localStorage || []), ...(info.sessionStorage || [])].filter((e) => e.pareceJwt);
  if (jwts.length) f.push({ id: "jwt-no-storage", severidade: "alta", titulo: `Token (JWT) em localStorage/sessionStorage (${jwts.length})`, detalhe: `Chaves: ${jwts.slice(0, 5).map((e) => e.nome).join(", ")}. Qualquer XSS consegue ler.`, correcao: "Guarde a sessão em cookie HttpOnly; Secure; SameSite." });
  const segredos = [...(info.localStorage || []), ...(info.sessionStorage || [])].filter((e) => !e.pareceJwt && NOME_SEGREDO_RE.test(e.nome) && e.tamanho > 8);
  if (segredos.length) f.push({ id: "segredo-no-storage", severidade: "media", titulo: `Chaves com nome de segredo no storage (${segredos.length})`, detalhe: `Nomes: ${segredos.slice(0, 6).map((e) => e.nome).join(", ")}.`, correcao: "Não guarde tokens ou chaves de API no navegador; use cookie HttpOnly." });
  const visiveis = (info.cookieNomes || []).filter((n) => NOME_SEGREDO_RE.test(n) || /^(sess|sid|php?sessid|connect\.sid)/i.test(n));
  if (visiveis.length) f.push({ id: "cookie-sessao-legivel", severidade: "media", titulo: `Cookie de sessão legível por script (${visiveis.length})`, detalhe: `Nomes: ${visiveis.slice(0, 6).join(", ")}. Sem HttpOnly, um XSS rouba a sessão.`, correcao: "Marque o cookie como HttpOnly; Secure; SameSite=Lax/Strict." });
  return f;
}
