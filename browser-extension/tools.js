/**
 * Painel de Ferramentas da extensão Mestre do PC.
 * Abre numa janela própria e age na aba que estava ativa (activeTab).
 */
import {
  ADMIN_CLASS_LABEL, ADMIN_OPS, DEFAULT_DESIGN, EXTRACT_TYPES, SEARCH_ENGINES, THEMES,
  adminConfirmationOk, adminNeedsConfirmation, buildMarkdownDocument, buildPageSummary, canScriptUrl,
  CHAVE_FAVORITOS, construirTemplate, extensionsPageUrl, filtrarFavoritos, findAdminOp,
  formatJson, formatNoteText, isAnalyzableUrl, markdownFileName, normalizarFavoritos, normalizeDesign,
  ordenarFavoritos, rowsForType, rowsToObjects, safeFileName, searchEngineUrl, searchLines,
  auditarSegurancaPagina, summarizeCookies, summarizeStorageEntries, summaryPrompt, toCsv, tryParseJson, TOOL_VIEWS,
  escolherContextoHabilidade, habilidadeMarkdown,
} from "./tools-core.js";
import { buscarCapability, capacidades } from "./capabilities.js";
import { ed25519Disponivel, iniciarChaves } from "./bridge-crypto.js";
import { executarCapability } from "./agente-gateway.js";
import {
  clearFindHighlights, clearSiteData, collectDevInfo, collectSecurityInfo, extractPageRaw, extractPageTemplate,
  findInPage, installDevHook, pageToMarkdown, readNoteContext,
} from "./page-scripts.js";
import {
  autoDesignOriginsFor, applyDesignToTab, getDesignFor, hasAutoDesignPermission, saveDesignFor,
} from "./tools-actions.js";
import { askMestreAI, chatWithAIStream, decidirComIA, embedTextos, listSkillsMestre, runOperation, saveSkillsMestre, searchWeb, virusTotalUrl, waitForJob } from "./mestre-api.js";
import {
  CHAVE_HABILIDADES,
  deveSalvarAutomatico,
  extrairFatosMemoria,
  extrairJson,
  lerDecisoes,
  mesclarHabilidades,
  montarPromptContextoHabilidade,
  montarPromptDecisao,
  normalizarSalvas,
  validarHabilidades,
} from "./chat-core.js";
import { apagarMemoria, buscarMemorias, limparMemorias, listarMemorias, salvarMemoria } from "./memory-db.js";
import { contagemProgresso } from "./traducao-core.js";
import { consolidarMemoria } from "./memory-consolidar.js";
import { getSettings } from "./settings.js";
import { requestHostPermission } from "./llm-providers.js";
import { baixarComPasta } from "./downloads.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const state = { tab: null, raw: null, extracted: null, jsonText: "", jsonSummary: null, adminOp: null, markdown: "", markdownDoc: null, texto: "", template: "" };
const habilidadesState = { contexto: null, sugestoes: [], acervo: [], salvando: false };

function show(msg, type = "success") {
  const el = $("msg");
  el.textContent = msg;
  el.className = "msg show " + type;
  clearTimeout(show.t);
  show.t = setTimeout(() => { el.className = "msg"; }, 6000);
}

async function resolveTab() {
  const id = Number(params.get("tabId"));
  if (Number.isInteger(id) && id >= 0) {
    try { return await chrome.tabs.get(id); } catch { /* aba fechada */ }
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: "normal" });
  return tab || null;
}

async function inject(func, { world = "ISOLATED", args = [] } = {}) {
  if (!state.tab?.id) throw new Error("Nenhuma aba alvo. Abra o painel pelo popup ou pelo botão direito na página.");
  if (!canScriptUrl(state.tab.url || "")) throw new Error("O navegador não deixa extensões lerem esta página (interna ou loja).");
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: state.tab.id }, func, args, world });
    return r?.result;
  } catch (e) {
    throw new Error("Sem acesso à página. Abra o popup da extensão nessa aba e tente de novo. (" + e.message + ")");
  }
}

async function copy(text) {
  await navigator.clipboard.writeText(text);
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") node.textContent = v;
    else if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

/* ---------- navegação ---------- */

function selectView(view) {
  if (!TOOL_VIEWS.includes(view)) view = "extrair";
  for (const btn of document.querySelectorAll("nav button")) btn.setAttribute("aria-selected", String(btn.dataset.view === view));
  for (const v of TOOL_VIEWS) $("view-" + v).hidden = v !== view;
  if (view === "dev") refreshDev().catch((e) => show(e.message, "error"));
  if (view === "design") loadDesign().catch(() => {});
}

/* ---------- extrair ---------- */

async function getRaw(force = false) {
  if (!state.raw || force) state.raw = await inject(extractPageRaw);
  return state.raw;
}

function renderTable({ headers, rows }) {
  const table = $("extractTable");
  table.replaceChildren();
  table.append(el("thead", {}, [el("tr", {}, headers.map((h) => el("th", { text: h })))]));
  const body = el("tbody");
  for (const row of rows.slice(0, 1000)) body.append(el("tr", {}, headers.map((_, i) => el("td", { text: row[i] ?? "" }))));
  table.append(body);
  $("extractCount").textContent = rows.length
    ? `${rows.length} item(ns)${rows.length > 1000 ? " (mostrando 1000; o arquivo leva todos)" : ""}.`
    : "Nada desse tipo nesta página.";
}

async function doExtract() {
  const raw = await getRaw(true);
  const type = $("extractType").value;
  state.extracted = { type, ...rowsForType(type, raw) };
  renderTable(state.extracted);
  for (const id of ["btnCopyTsv", "btnCsv", "btnJsonDl"]) $(id).disabled = state.extracted.rows.length === 0;
}

/* ---------- JSON ---------- */

function renderJson(text) {
  state.jsonText = text;
  const term = $("jsonSearch").value;
  const hits = new Set(searchLines(text, term));
  const pre = $("jsonOut");
  pre.replaceChildren();
  text.split("\n").forEach((line, i) => {
    pre.append(hits.has(i + 1) ? el("span", { class: "hit", text: line }) : document.createTextNode(line));
    pre.append("\n");
  });
  $("jsonHits").textContent = term ? `${hits.size} linha(s) com "${term}"` : "";
  $("btnJsonCopy").disabled = !text;
  $("btnJsonSave").disabled = !text;
  if (hits.size) pre.querySelector(".hit")?.scrollIntoView({ block: "center" });
}

async function doJsonView() {
  const raw = await getRaw(true);
  const looksJson = /json/i.test(raw.contentType) || /^\s*[[{]/.test(raw.text);
  const parsed = tryParseJson(raw.text);
  if (!parsed.ok) {
    renderJson("");
    show(looksJson ? "JSON inválido: " + parsed.error : "Esta página não é um JSON. Use 'Resumo em JSON da página'.", "error");
    return;
  }
  state.jsonSummary = null;
  $("btnJsonAI").disabled = true;
  renderJson(formatJson(parsed.value));
}

async function doJsonSummary() {
  const raw = await getRaw(true);
  state.jsonSummary = buildPageSummary(raw);
  renderJson(formatJson(state.jsonSummary));
  $("btnJsonAI").disabled = false;
}

/* ---------- design ---------- */

function readDesignForm() {
  return normalizeDesign({
    theme: $("designTheme").value,
    fontScale: $("designFont").value,
    maxWidth: $("designWidth").value,
    hideAds: $("designAds").checked,
    // cores personalizadas só contam com a caixa marcada (sem marcar = tema padrão)
    ...( $("designCores").checked
      ? { corFundo: $("designBg").value, corTexto: $("designText").value, corLink: $("designLink").value }
      : {}),
  });
}

function fillDesignForm(prefs) {
  const p = normalizeDesign(prefs || DEFAULT_DESIGN);
  $("designTheme").value = p.theme;
  $("designFont").value = String(p.fontScale);
  $("designFontVal").textContent = p.fontScale + "%";
  $("designWidth").value = String(p.maxWidth);
  $("designAds").checked = p.hideAds;
  const temCores = Boolean(p.corFundo || p.corTexto || p.corLink);
  $("designCores").checked = temCores;
  $("designCoresBox").hidden = !temCores;
  $("designBg").value = p.corFundo || "#ffffff";
  $("designText").value = p.corTexto || "#111111";
  $("designLink").value = p.corLink || "#0059b3";
}

/** Preview imediato: aplica na aba o que está no formulário, sem salvar. */
async function preverDesign() {
  if (!state.tab?.id || !canScriptUrl(state.tab?.url || "")) return;
  await applyDesignToTab(state.tab.id, readDesignForm());
}

async function loadDesign() {
  fillDesignForm(state.tab?.url ? await getDesignFor(state.tab.url) : null);
  $("designAuto").checked = state.tab?.url ? await hasAutoDesignPermission(state.tab.url) : false;
}

/* ---------- modo dev ---------- */

function kv(title, obj) {
  const card = el("div", { class: "card" }, [el("h3", { text: title })]);
  const ul = el("ul", { class: "plain" });
  for (const [k, v] of Object.entries(obj)) ul.append(el("li", { text: `${k}: ${Array.isArray(v) ? v.join(", ") || "—" : v}` }));
  card.append(ul);
  return card;
}

async function refreshDev() {
  await inject(installDevHook, { world: "MAIN" });
  const info = await inject(collectDevInfo, { world: "MAIN" });
  const out = $("devOut");
  out.replaceChildren();
  out.append(kv("Frameworks detectados", { encontrados: info.frameworks.length ? info.frameworks : ["nenhum detectado"] }));
  out.append(kv("Tempo de carregamento", info.tempo));
  const cookies = summarizeCookies(info.cookieString);
  out.append(kv("Armazenamento (só nomes, sem valores)", {
    cookies: `${cookies.total}`,
    "nomes dos cookies": cookies.nomes,
    localStorage: `${summarizeStorageEntries(info.localStorage).total} chave(s), ~${summarizeStorageEntries(info.localStorage).tamanhoAproxKB} KB`,
    "chaves do localStorage": summarizeStorageEntries(info.localStorage).nomes,
    sessionStorage: `${summarizeStorageEntries(info.sessionStorage).total} chave(s)`,
    "service worker ativo": info.serviceWorker ? "sim" : "não",
    recursos: info.recursos,
  }));
  const errCard = el("div", { class: "card" }, [el("h3", { text: `Erros do console (${info.erros.length})` })]);
  if (!info.erros.length) errCard.append(el("p", { class: "hint", text: "Nenhum erro desde que o painel abriu. Use a página e clique em Atualizar." }));
  for (const e of info.erros) errCard.append(el("pre", { text: `[${e.kind}] ${new Date(e.at).toLocaleTimeString("pt-BR")} ${e.msg}` }));
  out.append(errCard);
  out.append(el("p", { class: "hint", text: cookies.observacao }));
}


/** Auditoria azul passiva: só lê a aba aberta pelo usuário e mostra o que o dono da página deve corrigir. */
async function auditarSeguranca() {
  const info = await inject(collectSecurityInfo, { world: "MAIN" });
  const out = $("auditOut");
  out.replaceChildren();
  const achados = auditarSegurancaPagina(info);
  const card = el("div", { class: "card" }, [el("h3", { text: `Auditoria azul: ${achados.length} achado(s)` })]);
  if (!achados.length) card.append(el("p", { class: "hint", text: "Nada para corrigir nos itens verificados." }));
  const rotulo = { alta: "ALTA", media: "MÉDIA", baixa: "BAIXA", info: "INFO" };
  for (const a of achados) {
    card.append(el("pre", { text: `[${rotulo[a.severidade]}] ${a.titulo}\n${a.detalhe}\nComo corrigir: ${a.correcao}` }));
  }
  out.append(card);
  out.append(el("p", { class: "hint", text: "Leitura passiva da aba atual: um HEAD sem cookies na própria página. Nomes de cookies/storage, nunca valores. Use só em sites seus ou autorizados." }));
}

/* ---------- nota rápida ---------- */

/* ---------- administração ---------- */

function renderAdminList() {
  const list = $("adminList");
  const groups = [...new Set(ADMIN_OPS.map((o) => o.grupo))];
  for (const g of groups) {
    list.append(el("h3", { text: g }));
    const grid = el("div", { class: "grid" });
    for (const op of ADMIN_OPS.filter((o) => o.grupo === g)) {
      const b = el("button", { "data-op": op.id }, [op.titulo, el("span", { class: "badge " + op.classe, text: ADMIN_CLASS_LABEL[op.classe] })]);
      if (op.elevado) b.append(el("span", { class: "badge elevado", text: "UAC" }));
      b.addEventListener("click", () => selectAdmin(op.id));
      grid.append(b);
    }
    list.append(grid);
  }
}

function updateAdminRunButton() {
  const op = state.adminOp;
  $("btnAdminRun").disabled = !adminConfirmationOk(op, { checked: $("adminConfirm").checked, typed: $("adminTyped").value });
}

function selectAdmin(id, autorun = false) {
  const op = findAdminOp(id);
  if (!op) return;
  state.adminOp = op;
  $("adminDetail").hidden = false;
  $("adminTitle").textContent = op.titulo;
  const badges = $("adminBadges");
  badges.replaceChildren(el("span", { class: "badge " + op.classe, text: ADMIN_CLASS_LABEL[op.classe] }));
  if (op.elevado) badges.append(el("span", { class: "badge elevado", text: "Administrador (UAC)" }));
  if (op.confirmacao === "dupla") badges.append(el("span", { class: "badge destrutiva", text: "Confirmação dupla" }));
  $("adminDesc").textContent = op.descricao;
  $("adminConfirm").checked = false;
  $("adminTyped").value = "";
  $("adminConfirmBox").hidden = !adminNeedsConfirmation(op);
  $("adminWordBox").hidden = op.confirmacao !== "dupla";
  $("adminWord").textContent = op.palavra || "";
  $("btnAdminRun").className = op.classe === "destrutiva" ? "danger" : "primary";
  $("adminOut").hidden = true;
  updateAdminRunButton();
  $("adminDetail").scrollIntoView({ block: "nearest" });
  if (autorun && !adminNeedsConfirmation(op)) runAdmin();
}

async function runAdmin() {
  const op = state.adminOp;
  if (!adminConfirmationOk(op, { checked: $("adminConfirm").checked, typed: $("adminTyped").value })) {
    show("Confirme antes de executar.", "error");
    return;
  }
  if (op.confirmacao === "dupla" && !window.confirm(`Última confirmação: ${op.titulo}. Continuar?`)) return;
  const out = $("adminOut");
  out.hidden = false;
  out.textContent = "Enviando para o Mestre…";
  $("btnAdminRun").disabled = true;
  try {
    const job = await runOperation(op.id);
    out.textContent = `Aceito (job ${job.jobId}). Aguardando saída…`;
    const st = await waitForJob(job.jobId, {
      timeoutMs: 180000,
      onUpdate: (s) => { if (s.output) out.textContent = s.output; },
    });
    out.textContent = (st.output || "(sem saída)") + `\n\n[${st.state}${st.exitCode != null ? ", código " + st.exitCode : ""}]`;
  } catch (e) {
    out.textContent = op.id === "admin_reiniciar_mestre"
      ? "O Mestre está reiniciando (a conexão caiu, o que é esperado). Aguarde uns 20 s e clique em Atualizar no popup."
      : "Falha: " + e.message;
  } finally {
    $("adminConfirm").checked = false;
    $("adminTyped").value = "";
    updateAdminRunButton();
  }
}

/* ---------- ligações ---------- */

function on(id, fn) {
  $(id).addEventListener("click", async () => {
    try { await fn(); } catch (e) { show(e.message, "error"); }
  });
}

function wire() {
  for (const btn of document.querySelectorAll("nav button")) btn.addEventListener("click", () => selectView(btn.dataset.view));
  for (const t of EXTRACT_TYPES) $("extractType").append(el("option", { value: t.id, text: t.label }));
  for (const [id, t] of Object.entries(THEMES)) $("designTheme").append(el("option", { value: id, text: t.label }));

  on("btnExtract", doExtract);
  on("btnCopyTsv", async () => { await copy(toCsv([state.extracted.headers, ...state.extracted.rows], "\t")); show("Copiado (cole no Excel ou Sheets)."); });
  on("btnCsv", async () => download(safeFileName(`${state.raw?.title}-${state.extracted.type}`, "csv"), "\ufeff" + toCsv([state.extracted.headers, ...state.extracted.rows]), "text/csv;charset=utf-8"));
  on("btnJsonDl", async () => download(safeFileName(`${state.raw?.title}-${state.extracted.type}`, "json"), formatJson({ url: state.raw?.url, tipo: state.extracted.type, itens: rowsToObjects(state.extracted) }), "application/json"));

  on("btnJsonView", doJsonView);
  on("btnJsonSummary", doJsonSummary);
  $("jsonSearch").addEventListener("input", () => renderJson(state.jsonText));
  on("btnJsonCopy", async () => { await copy(state.jsonText); show("JSON copiado."); });
  on("btnJsonSave", async () => download(safeFileName(state.raw?.title || "pagina", "json"), state.jsonText, "application/json"));
  on("btnJsonAI", async () => {
    if (!state.jsonSummary) throw new Error("Gere o resumo em JSON primeiro.");
    $("btnJsonAI").disabled = true;
    try {
      show("Enviando para a IA do Mestre…");
      const answer = await askMestreAI(summaryPrompt(state.jsonSummary));
      renderJson(state.jsonText + "\n\n/* Resposta da IA do Mestre */\n" + answer);
      show("Resposta da IA adicionada no fim.");
    } finally { $("btnJsonAI").disabled = false; }
  });

  $("designFont").addEventListener("input", () => { $("designFontVal").textContent = $("designFont").value + "%"; });
  $("designCores").addEventListener("change", (e) => {
    $("designCoresBox").hidden = !e.target.checked;
    preverDesign().catch(() => {});
  });
  // Preview imediato do editor de cores e da fonte (só na aba, sem salvar).
  for (const id of ["designBg", "designText", "designLink"]) {
    $(id).addEventListener("input", () => { preverDesign().catch(() => {}); });
  }
  on("btnDesignApply", async () => {
    const prefs = readDesignForm();
    if (!canScriptUrl(state.tab?.url || "")) throw new Error("Esta página não aceita design.");
    await applyDesignToTab(state.tab.id, prefs);
    await saveDesignFor(state.tab.url, prefs);
    show("Design aplicado e salvo para este site.");
  });
  on("btnDesignReset", async () => {
    fillDesignForm(DEFAULT_DESIGN);
    if (canScriptUrl(state.tab?.url || "")) await applyDesignToTab(state.tab.id, null);
    if (state.tab?.url) await saveDesignFor(state.tab.url, DEFAULT_DESIGN);
    show("Design original restaurado.");
  });
  $("designAuto").addEventListener("change", async (e) => {
    try {
      const origins = autoDesignOriginsFor(state.tab?.url || "");
      if (!origins.length) throw new Error("Esta página não aceita design (página interna do navegador).");
      if (e.target.checked) {
        const ok = await chrome.permissions.request({ origins });
        e.target.checked = ok;
        show(ok ? "Permissão concedida só para " + new URL(origins[0]).host + "; o design salvo será reaplicado ao abrir este site."
                 : "Permissão negada; o design volta pelo popup.", ok ? "success" : "error");
      } else {
        await chrome.permissions.remove({ origins });
        show("Reaplicação automática desligada para este site.");
      }
    } catch (err) { show(err.message, "error"); }
  });

  on("btnDevRefresh", refreshDev);
  on("btnExtPage", async () => {
    await chrome.tabs.create({ url: extensionsPageUrl(navigator.userAgent) });
    show("Página de extensões aberta.");
  });
  on("btnAuditSeg", auditarSeguranca);
  on("btnHardReload", async () => { await chrome.tabs.reload(state.tab.id, { bypassCache: true }); show("Página recarregada sem cache. Clique em Atualizar painel depois que carregar."); });
  $("clearConfirm").addEventListener("change", (e) => { $("btnClearSite").disabled = !e.target.checked; });
  on("btnClearSite", async () => {
    if (!$("clearConfirm").checked) return;
    const host = new URL(state.tab.url).host;
    if (!window.confirm(`Limpar os dados de ${host}? Você pode sair da conta nesse site.`)) return;
    const done = await inject(clearSiteData);
    $("clearConfirm").checked = false;
    $("btnClearSite").disabled = true;
    show(`Limpo em ${host}: ${done.join(", ") || "nada a limpar"}. Recarregue a página.`);
  });

  on("btnAdminRun", runAdmin);

  on("btnOneNoteCopy", async () => {
    let ctx = { title: state.tab?.title, url: state.tab?.url, selection: "" };
    try { ctx = (await inject(readNoteContext)) || ctx; } catch { /* página interna */ }
    await copy(formatNoteText(ctx.title, ctx.url, ctx.selection));
    show("Nota copiada. Cole no OneNote (Ctrl+V).");
  });

  renderAdminList();
  $("adminConfirm").addEventListener("change", updateAdminRunButton);
  $("adminTyped").addEventListener("input", updateAdminRunButton);
  on("btnAdminRun", runAdmin);

  wirePesquisa();
  wireMarkdown();
  wireSeguranca();
  wireHabilidades();
  wireMemoria();
  wireAgente();
  wireFavoritos();
  wireTexto();
  wireTemplate();
  wireTradutor();
}

/* ---------- Extrair texto completo ---------- */

function wireTexto() {
  on("btnTextoFull", async () => {
    const raw = await getRaw(true);
    state.texto = raw.text || "";
    $("textoInfo").textContent = state.texto
      ? `${state.texto.length} caractere(s) do texto da página${state.texto.length >= 400000 ? " (truncado em 400 mil)" : ""}.`
      : "Nenhum texto nesta página.";
    $("btnTextoCopy").disabled = !state.texto;
    $("btnTextoSave").disabled = !state.texto;
  });
  on("btnTextoCopy", async () => {
    if (!state.texto) throw new Error("Extraia o texto primeiro.");
    await copy(state.texto);
    show("Texto copiado.");
  });
  on("btnTextoSave", async () => {
    if (!state.texto) throw new Error("Extraia o texto primeiro.");
    // usa a pasta de download memorizada pelo Mestre (downloads.js)
    await baixarComPasta(safeFileName(`${state.raw?.title || "pagina"}-texto`, "txt"), state.texto);
    show("Arquivo .txt salvo na pasta memorizada.");
  });
}

/* ---------- Favoritos ---------- */

const estadoFavoritos = { lista: [] };

async function lerFavoritos() {
  const dado = (await chrome.storage.local.get(CHAVE_FAVORITOS))[CHAVE_FAVORITOS];
  return normalizarFavoritos(dado);
}

function renderFavoritos() {
  const termo = $("favBusca").value;
  const lista = ordenarFavoritos(filtrarFavoritos(estadoFavoritos.lista, termo));
  $("favInfo").textContent = estadoFavoritos.lista.length
    ? `${estadoFavoritos.lista.length} favorito(s)${termo.trim() ? ` — ${lista.length} no filtro` : ""}.`
    : "Nenhum favorito ainda. Use o botão acima ou o menu “⭐ Favoritar” (botão direito) na página.";
  const box = $("favLista");
  box.replaceChildren();
  for (const f of lista) {
    const card = el("div", { class: "card" });
    const abrir = el("button", { text: "↗ Abrir", title: "Abrir em nova aba" });
    abrir.addEventListener("click", () => chrome.tabs.create({ url: f.url }).catch(() => {}));
    const excluir = el("button", { text: "🗑️", title: "Excluir favorito" });
    excluir.addEventListener("click", async () => {
      estadoFavoritos.lista = estadoFavoritos.lista.filter((x) => x.id !== f.id);
      await chrome.storage.local.set({ [CHAVE_FAVORITOS]: estadoFavoritos.lista });
      renderFavoritos();
      show("Favorito excluído.");
    });
    card.append(el("div", {}, [abrir, el("span", { text: " " }), excluir, el("span", { text: " " }), el("b", { text: f.titulo })]));
    const meta = [f.categoria ? `🏷️ ${f.categoria}` : "", f.criadoEm ? new Date(f.criadoEm).toLocaleString("pt-BR") : "", String(f.url).slice(0, 110)]
      .filter(Boolean).join(" · ");
    card.append(el("p", { class: "hint", text: meta, style: "margin:4px 0 0" }));
    box.append(card);
  }
}

async function recarregarFavoritos() {
  estadoFavoritos.lista = await lerFavoritos();
  renderFavoritos();
}

function wireFavoritos() {
  recarregarFavoritos().catch(() => {});
  on("btnFavAdd", async () => {
    const url = state.tab?.url || "";
    if (!/^https?:\/\//i.test(url)) throw new Error("Nenhuma página web (http/https) nesta aba para favoritar.");
    const lista = await lerFavoritos();
    if (lista.some((f) => f.url === url)) { show("Este link já está nos favoritos.", "error"); return; }
    const [novo] = normalizarFavoritos([{
      url,
      titulo: state.tab.title || "",
      categoria: $("favCategoria").value,
      criadoEm: new Date().toISOString(),
    }]);
    lista.push(novo);
    await chrome.storage.local.set({ [CHAVE_FAVORITOS]: lista });
    estadoFavoritos.lista = lista;
    $("favCategoria").value = "";
    renderFavoritos();
    show("Página favoritada (vai direto para a lista, mesmo acervo do menu de contexto).");
  });
  on("btnFavExport", () => {
    if (!estadoFavoritos.lista.length) throw new Error("Nenhum favorito para exportar.");
    download(safeFileName("favoritos-mestre", "json"), formatJson(estadoFavoritos.lista), "application/json");
  });
  $("favBusca").addEventListener("input", renderFavoritos);
  // O background também grava nesta chave (menu de contexto): acompanha as mudanças.
  chrome.storage.onChanged?.addListener((mudancas, area) => {
    if (area === "local" && mudancas[CHAVE_FAVORITOS]) recarregarFavoritos().catch(() => {});
  });
}

/* ---------- Template clonador ---------- */

function wireTemplate() {
  on("btnTemplate", async () => {
    const coleta = await inject(extractPageTemplate);
    if (!coleta?.body?.trim() && !(coleta?.styles || []).length) throw new Error("Não consegui extrair a estrutura desta página.");
    state.template = construirTemplate(coleta);
    $("templateOut").textContent = state.template;
    $("templateInfo").textContent =
      `Template: ${coleta.body.length} car. do body, ${(coleta.styles || []).length} estilo(s), ${(coleta.images || []).length} imagem(ns), ${(coleta.forms || []).length} formulário(s).`;
    $("btnTemplateCopy").disabled = !state.template;
    $("btnTemplateSave").disabled = !state.template;
  });
  on("btnTemplateCopy", async () => {
    if (!state.template) throw new Error("Monte o template primeiro.");
    await copy(state.template);
    show("Template copiado.");
  });
  on("btnTemplateSave", async () => {
    if (!state.template) throw new Error("Monte o template primeiro.");
    await baixarComPasta(safeFileName(`${state.tab?.title || "pagina"}-template`, "html"), state.template, "text/html;charset=utf-8");
    show("Template .html salvo na pasta memorizada.");
  });
}

/* ---------- Tradutor de página ---------- */

let tradIntervalo = null;

function limparMonitorTraducao() {
  clearInterval(tradIntervalo);
  tradIntervalo = null;
}

/** Acompanha o progresso lendo o estado do script injetado na aba. */
function monitorarTraducao() {
  limparMonitorTraducao();
  tradIntervalo = setInterval(async () => {
    try {
      const st = await inject(() => (window.__mestreTradutor ? window.__mestreTradutor.obterEstado() : null));
      if (!st) throw new Error("Tradutor indisponível (a página foi recarregada).");
      $("tradStatus").textContent = st.ativo
        ? `Traduzindo… ${contagemProgresso(st.feitos, st.lotes).texto}${st.erro ? " — " + st.erro : ""}`
        : `Tradução parada: ${contagemProgresso(st.feitos, st.lotes).texto}.`;
      $("btnTradRestaurar").disabled = !st.temTraducao;
      if (!st.ativo) {
        limparMonitorTraducao();
        $("btnTraduzir").disabled = false;
        $("btnTradParar").disabled = true;
        show(st.cancelado ? "Tradução interrompida. O que já foi traduzido continua na tela até “Restaurar original”."
          : st.erro ? "Tradução falhou: " + st.erro
          : `Tradução concluída: ${st.coletados} trecho(s) traduzido(s).`);
      }
    } catch (e) {
      limparMonitorTraducao();
      $("btnTraduzir").disabled = false;
      $("btnTradParar").disabled = true;
      $("btnTradRestaurar").disabled = true;
      $("tradStatus").textContent = e.message;
    }
  }, 1500);
}

function wireTradutor() {
  on("btnTraduzir", async () => {
    const idioma = $("tradIdioma").value.trim() || "pt-br";
    if (!state.tab?.id || !canScriptUrl(state.tab?.url || "")) throw new Error("Esta página não aceita tradução.");
    $("btnTraduzir").disabled = true;
    $("btnTradParar").disabled = false;
    $("tradStatus").textContent = "Injetando o tradutor na página…";
    try {
      await chrome.scripting.executeScript({ target: { tabId: state.tab.id }, files: ["traducao-pagina.js"] });
      const r = await inject((idioma) => window.__mestreTradutor.iniciar(idioma), { args: [idioma] });
      if (r?.erro) throw new Error(r.erro);
      monitorarTraducao();
    } catch (e) {
      $("btnTraduzir").disabled = false;
      $("btnTradParar").disabled = true;
      throw e;
    }
  });
  on("btnTradParar", async () => {
    await inject(() => window.__mestreTradutor?.parar());
    show("Interrompendo no fim do lote atual…");
  });
  on("btnTradRestaurar", async () => {
    const n = await inject(() => (window.__mestreTradutor ? window.__mestreTradutor.restaurar() : 0));
    limparMonitorTraducao();
    $("btnTraduzir").disabled = false;
    $("btnTradParar").disabled = true;
    $("btnTradRestaurar").disabled = true;
    $("tradStatus").textContent = "";
    show(`${n} trecho(s) restaurado(s) para o original.`);
  });
}

/* ---------- 🎛️ Agente — capabilities (browser-agent.local) ---------- */

let chavesProntas = null;

async function preencherCatalogoAgente() {
  const lista = capacidades();
  const select = $("agCap");
  select.replaceChildren();
  for (const c of lista) {
    const risco = c.riskLevel === "low" ? "🟢" : c.riskLevel === "medium" ? "🟡" : "🔴";
    select.append(el("option", { value: c.id, text: `${risco} ${c.id} · ${c.categoria}` }));
  }
  atualizarEstadoAgente();
}

async function selecionarCapabilityAgente() {
  const c = buscarCapability($("agCap").value) || null;
  const info = $("agInfo");
  if (!c) { info.hidden = true; $("btnAgExec").disabled = true; return; }
  const props = c.inputSchema?.properties || {};
  const exemplo = {};
  for (const [k, spec] of Object.entries(props)) {
    if (Array.isArray(spec.enum)) exemplo[k] = spec.enum[0];
    else if (spec.type === "integer") exemplo[k] = spec.minimum ?? 1;
    else exemplo[k] = "(preencher)";
  }
  info.hidden = false;
  info.textContent = JSON.stringify({ id: c.id, riskLevel: c.riskLevel, requiredApproval: c.requiredApproval, exemplo_args: exemplo, description: c.description }, null, 2);
  if (!Object.keys(exemplo).length) $("agArgs").value = "{}";
  else $("agArgs").value = formatJson(exemplo);
  $("btnAgExec").disabled = false;
}

async function atualizarEstadoAgente() {
  try {
    chavesProntas = chavesProntas || await ed25519Disponivel();
    $("agStatus").textContent = chavesProntas
      ? "Ed25519 ✓ (receibos disponíveis)"
      : "⚠️ sem Ed25519 no WebCrypto: ferramentas medium/high ficam bloqueadas (fail-closed)";
  } catch (e) {
    $("agStatus").textContent = "⚠️ " + e.message;
  }
}

async function executarCapabilityAgente() {
  const id = $("agCap").value;
  const capability = buscarCapability(id);
  if (!capability) return;
  let args = {};
  const cru = $("agArgs").value.trim() || "{}";
  try { args = JSON.parse(cru); } catch { throw new Error("Args JSON inválido."); }
  const aprovado = $("agAprova").checked;
  if (exigeAprovacao(capability) && !aprovado) {
    throw new Error(`Ferramenta de risco "${capability.riskLevel}" exige a caixa “Aprovo”: o receibo Ed25519 só é gerado com confirmação humana.`);
  }
  $("btnAgExec").disabled = true;
  const saida = $("agOut");
  saida.hidden = false;
  saida.textContent = "Executando\u2026";
  try {
    const r = await executarCapability(id, args, { aprovado });
    saida.textContent = typeof r === "string" ? r : formatJson(r);
    show(r.receibo ? `Executado com receibo ${r.receibo}.` : "Executado (sem receibo).");
    if (exigeAprovacao(capability)) $("agAprova").checked = false;
  } catch (e) {
    saida.textContent = "(falha) " + e.message;
    show(e.message, "error");
  } finally {
    $("btnAgExec").disabled = false;
  }
}

function wireAgente() {
  preencherCatalogoAgente().catch((e) => { $("agStatus").textContent = "⚠️ " + e.message; });
  on("btnAgCatalog", () => preencherCatalogoAgente().catch((e) => show(e.message, "error")));
  on("btnAgInfo", () => selecionarCapabilityAgente().catch((e) => show(e.message, "error")));
  $("agCap").addEventListener("change", selecionarCapabilityAgente);
  on("btnAgExec", executarCapabilityAgente);
  atualizarEstadoAgente().catch(() => {});
}

/* ---------- Pesquisa no navegador ---------- */

function wirePesquisa() {
  for (const [id, e] of Object.entries(SEARCH_ENGINES)) $("searchEngine").append(el("option", { value: id, text: e.label }));

  on("btnFindPage", async () => {
    const termo = $("searchTerm").value.trim();
    if (!termo) throw new Error("Digite o termo que quer achar nesta página.");
    const r = await inject(findInPage, { args: [termo] });
    $("findCount").textContent = r?.count ? `✅ ${r.count} ocorrência(s) destacada(s).` : "Nada encontrado nesta página.";
    $("btnFindClear").disabled = !r?.count;
    show(r?.count ? `“${termo}” marcado ${r.count}x.` : "Nenhuma ocorrência.", r?.count ? "success" : "error");
  });
  on("btnFindClear", async () => {
    await inject(clearFindHighlights);
    $("findCount").textContent = "";
    $("btnFindClear").disabled = true;
    show("Marcas removidas.");
  });
  on("btnSearchSelected", async () => {
    const sel = String(await inject(() => String(window.getSelection() || "").trim()) || "").slice(0, 200);
    if (!sel) throw new Error("Selecione um texto na página primeiro.");
    $("searchTerm").value = sel;
    const r = await inject(findInPage, { args: [sel] });
    $("findCount").textContent = `✅ ${r?.count || 0} ocorrência(s) da seleção.`;
    $("btnFindClear").disabled = !r?.count;
  });
  on("btnWebSearch", async () => {
    const termo = $("searchTerm").value.trim();
    if (!termo) throw new Error("Digite o termo da pesquisa.");
    $("webResults").replaceChildren(el("p", { class: "hint", text: "Pesquisando na web pelo Mestre…" }));
    const resultados = await searchWeb(termo, Number($("webMax").value));
    renderWebResults(resultados);
  });
  on("btnSearchEngine", async () => {
    const termo = $("searchTerm").value.trim();
    const url = searchEngineUrl($("searchEngine").value, termo);
    if (!url) throw new Error("Digite o termo da pesquisa.");
    await chrome.tabs.create({ url });
    show("Busca aberta em nova aba.");
  });
  on("btnSearchTabs", async () => {
    const termo = $("searchTerm").value.trim().toLowerCase();
    const abas = await chrome.tabs.query({});
    const achadas = termo
      ? abas.filter((t) => `${t.title} ${t.url}`.toLowerCase().includes(termo))
      : [];
    renderTabsResults(achadas, termo);
  });
}

function renderWebResults(resultados) {
  const box = $("webResults");
  if (!Array.isArray(resultados) || !resultados.length) {
    box.replaceChildren(el("p", { class: "hint", text: "O Mestre não retornou resultados para esta busca." }));
    return;
  }
  box.replaceChildren(...resultados.map((r) => {
    const card = el("div", { class: "card" });
    const a = el("a", { href: r.url || r.link || "#", target: "_blank", rel: "noopener noreferrer", text: r.title || r.url || "(sem título)" });
    card.append(a);
    if (r.snippet || r.description) card.append(el("p", { class: "hint", text: String(r.snippet || r.description).slice(0, 300) }));
    if (r.url || r.link) card.append(el("p", { class: "hint", text: String(r.url || r.link).slice(0, 120) }));
    return card;
  }));
}

function renderTabsResults(abas, termo) {
  const box = $("tabsResults");
  if (!termo) { box.replaceChildren(el("p", { class: "hint", text: "Digite um termo para filtrar as abas." })); return; }
  if (!abas.length) { box.replaceChildren(el("p", { class: "hint", text: `Nenhuma aba aberta contém “${termo}”.` })); return; }
  box.replaceChildren(...abas.map((t) => {
    const linha = el("div", { class: "card" });
    const b = el("button", { text: "Ir para esta aba" });
    b.addEventListener("click", () => chrome.tabs.update(t.id, { active: true }).catch(() => {}));
    linha.append(el("p", { class: "hint", text: `${t.title || "(sem título)"} — ${String(t.url || "").slice(0, 90)}` }), b);
    return linha;
  }));
}

/* ---------- Markdown completo ---------- */

function wireMarkdown() {
  on("btnMarkdown", doMarkdown);
  on("btnMarkdownCopy", async () => { await copy(state.markdown); show("Markdown copiado."); });
  on("btnMarkdownSave", async () => download(markdownFileName(state.markdownDoc?.title, state.markdownDoc?.url), state.markdown, "text/markdown;charset=utf-8"));
  on("btnMarkdownAI", async () => {
    if (!state.markdown) throw new Error("Gere o Markdown primeiro.");
    $("btnMarkdownAI").disabled = true;
    try {
      show("Enviando o Markdown para a IA do Mestre…");
      const resposta = await askMestreAI(`Resuma e explique a página abaixo em português, em no máximo 12 linhas.\n\n${state.markdown.slice(0, 12000)}`);
      $("markdownOut").textContent = state.markdown + "\n\n<!-- Resposta da IA do Mestre -->\n\n" + resposta;
      state.markdown = $("markdownOut").textContent;
      show("Resposta da IA anexada ao fim.");
    } finally { $("btnMarkdownAI").disabled = false; }
  });
}

async function doMarkdown() {
  const r = await inject(pageToMarkdown);
  if (!r?.markdown) throw new Error("Não consegui ler o conteúdo desta página.");
  const doc = buildMarkdownDocument({ title: r.title, url: r.url, body: r.markdown, generatedAt: r.generatedAt });
  state.markdownDoc = r;
  state.markdown = doc;
  $("markdownOut").textContent = doc;
  $("markdownInfo").textContent = `${r.markdown.length} caracteres de conteúdo${r.truncated ? " (truncado)" : ""} — ${doc.length} no documento final.`;
  for (const id of ["btnMarkdownCopy", "btnMarkdownSave", "btnMarkdownAI"]) $(id).disabled = false;
  show("Markdown gerado.");
}

/* ---------- Habilidades da página (JSON ou Markdown) ---------- */

function renderSugestoes(sugestoes, decisoes) {
  const box = $("skillSugestoes");
  box.replaceChildren();
  sugestoes.forEach((h, i) => {
    const card = el("label", { class: "card" });
    const check = el("input", { type: "checkbox" });
    check.checked = true;
    check.dataset.indice = String(i);
    card.append(el("div", {}, [check, el("b", { text: ` ${h.nome || "(sem nome)"}` })]));
    if (h.descricao) card.append(el("p", { text: h.descricao, style: "margin:4px 0 0" }));
    if (h.exemplo) card.append(el("p", { class: "hint", text: "Passos: " + h.exemplo, style: "margin:4px 0 0" }));
    if (decisoes?.[i]?.motivo) {
      const d = decisoes[i];
      card.append(el("p", { class: "hint", text: `🤖 ${d.decisao === "salvar" ? "salvar sozinho" : "pede permissão"} (confiança ${Number(d.confianca).toFixed(2)}): ${d.motivo}`, style: "margin:4px 0 0" }));
    }
    box.append(card);
  });
}

/** habilidades marcadas nos cards de sugestão. */
function escolhidasDoPainel() {
  const escolhidas = [];
  document.querySelectorAll("#skillSugestoes input[type=checkbox]").forEach((c) => {
    if (c.checked) escolhidas.push(habilidadesState.sugestoes[Number(c.dataset.indice)]);
  });
  return escolhidas.filter(Boolean);
}

function renderAcervo() {
  const box = $("skillAcervo");
  box.replaceChildren();
  if (!habilidadesState.acervo.length) {
    box.append(el("p", { class: "hint", text: "Nenhuma habilidade salva ainda. Gere com ✨ ou importe no chat (🗂️ Habilidades)." }));
    return;
  }
  box.append(el("p", { class: "hint", text: `${habilidadesState.acervo.length} habilidade(s) no acervo da extensão — usadas pelo chat em 🗂️ Habilidades (mesmo acervo).` }));
  for (const h of habilidadesState.acervo.slice(-6).reverse()) {
    const card = el("div", { class: "card" });
    const excluir = el("button", { text: "🗑️", title: "Remover do acervo da extensão", style: "float:right;padding:2px 6px" });
    excluir.addEventListener("click", async () => {
      habilidadesState.acervo = habilidadesState.acervo.filter((x) => x.id !== h.id);
      await chrome.storage.local.set({ [CHAVE_HABILIDADES]: habilidadesState.acervo });
      renderAcervo();
      show("Removida do acervo da extensão. Use ☁️ Sincronizar para ver o que o Mestre guarda.");
    });
    card.append(el("div", {}, [excluir, el("b", { text: h.nome || "(sem nome)" })]));
    if (h.descricao) card.append(el("p", { class: "hint", text: h.descricao, style: "margin:4px 0 0" }));
    box.append(card);
  }
}

async function carregarAcervo() {
  const salvo = (await chrome.storage.local.get(CHAVE_HABILIDADES))[CHAVE_HABILIDADES];
  habilidadesState.acervo = normalizarSalvas(salvo);
  return habilidadesState.acervo;
}

/** Entra no acervo local (chatSkills) e no Mestre (v10/data/skills). */
async function salvarHabilidades(sugestoes, { origem = "" } = {}) {
  if (!Array.isArray(sugestoes) || !sugestoes.length || habilidadesState.salvando) return;
  habilidadesState.salvando = true;
  try {
    const atuais = new Set(habilidadesState.acervo.map((h) => (h.nome || "").toLowerCase()));
    const acervo = mesclarHabilidades(habilidadesState.acervo, sugestoes, { origem });
    const adicionadas = acervo.habilidades.filter((h) => !atuais.has((h.nome || "").toLowerCase()));
    habilidadesState.acervo = acervo.habilidades;
    await chrome.storage.local.set({ [CHAVE_HABILIDADES]: habilidadesState.acervo });
    let onde = "extensão";
    if (adicionadas.length) {
      try {
        await saveSkillsMestre(adicionadas, { tipo: habilidadesState.contexto?.formato || "" });
        onde = "extensão + Mestre (agente local)";
      } catch (e) {
        onde = `extensão (Mestre indisponível: ${String(e.message).slice(0, 80)})`;
      }
    }
    renderAcervo();
    $("btnSkillSave").disabled = true;
    $("skillSaveHint").textContent = `Salva(s) em ${onde}: ${adicionadas.length} nova(s).`;
  } finally {
    habilidadesState.salvando = false;
  }
}

/** Lê o contexto da página: JSON puro se for JSON, senão Markdown. */
async function lerContextoHabilidade() {
  const raw = await getRaw(true);
  let escolha = escolherContextoHabilidade(raw, {});
  if (!escolha.ok) {
    const r = state.markdownDoc || await inject(pageToMarkdown);
    if (r?.markdown) {
      state.markdownDoc = r;
      if (!state.markdown) state.markdown = buildMarkdownDocument({ title: r.title, url: r.url, body: r.markdown, generatedAt: r.generatedAt });
      escolha = escolherContextoHabilidade(raw, { markdownDoc: state.markdown });
    }
  }
  habilidadesState.contexto = escolha.ok ? escolha : null;
  $("btnSkillGen").disabled = !escolha.ok;
  $("skillCtxInfo").textContent = escolha.ok
    ? `Contexto pronto: ${escolha.formato === "json" ? "🧾 JSON" : "📝 Markdown"} — ${escolha.contexto.length} caracteres (${escolha.motivo}).`
    : `Não consegui: ${escolha.motivo}.`;
  show(escolha.ok ? "Contexto lido. Clique em ✨ Gerar habilidades." : escolha.motivo, escolha.ok ? "success" : "error");
  return escolha;
}

/** Gera habilidades com a IA e decide salvar (automático) ou pedir permissão. */
async function gerarHabilidades() {
  const escolha = habilidadesState.contexto || await lerContextoHabilidade();
  if (!escolha.ok) throw new Error(escolha.motivo);
  const settings = await getSettings();
  if (settings.allowPageAnalysis !== true) {
    throw new Error("Nas opções, autorize “Enviar para IA” para mandar o contexto da página ao Ollama.");
  }
  $("btnSkillGen").disabled = true;
  const saida = $("skillOut");
  saida.hidden = false;
  saida.textContent = "Gerando habilidades…";
  try {
    const prompt = montarPromptContextoHabilidade({
      titulo: state.raw?.title,
      url: state.raw?.url,
      formato: escolha.formato,
      contexto: escolha.contexto,
    });
    let texto = "";
    await chatWithAIStream([{ role: "user", content: prompt }], {
      model: settings.analysisModel,
      onDelta: (d) => { texto += d; saida.textContent = texto; },
    });
    saida.textContent = texto;
    const leitura = extrairJson(texto);
    const sugestoes = leitura.ok ? validarHabilidades(leitura.valor) : [];
    habilidadesState.sugestoes = sugestoes;
    $("btnSkillCopy").disabled = !sugestoes.length;
    $("btnSkillMd").disabled = !sugestoes.length;
    if (!sugestoes.length) {
      renderSugestoes([]);
      $("btnSkillSave").disabled = true;
      $("btnSkillSelAll").hidden = true;
      show("A IA não devolveu JSON de habilidades; a resposta crua está no bloco abaixo.", "error");
      return;
    }
    renderSugestoes(sugestoes);
    const acervo = await carregarAcervo();
    const novas = sugestoes.filter((h) => !acervo.some((x) => (x.nome || "").toLowerCase() === (h.nome || "").toLowerCase()));
    if (settings.skillsAutoSave === true) {
      // Modo automático: o agente mestre já salva, sem pedir permissão.
      $("btnSkillSave").disabled = true;
      $("btnSkillSelAll").hidden = true;
      await salvarHabilidades(sugestoes, { origem: state.raw?.url || "" });
      show(`✨ ${sugestoes.length} habilidade(s) gerada(s) e salva(s) automaticamente.`);
    } else if (settings.usarDecisaoAuto !== false) {
      // Modelo de decisão decide: seguras/úteis → salva sozinho; o resto pede permissão.
      let decisoes = null;
      try {
        const resposta = await decidirComIA(montarPromptDecisao(sugestoes, { titulo: state.raw?.title, url: state.raw?.url }));
        const leituraDecisao = extrairJson(resposta);
        decisoes = lerDecisoes(leituraDecisao.ok ? leituraDecisao.valor : [], sugestoes.length);
      } catch { decisoes = null; } // falha fechada: tudo vai para revisão
      const auto = decisoes ? sugestoes.filter((h, i) => deveSalvarAutomatico(decisoes[i])) : [];
      if (auto.length) await salvarHabilidades(auto, { origem: state.raw?.url || "" });
      const restantes = sugestoes.filter((h) => !auto.includes(h));
      const decid = decisoes ? restantes.map((h) => decisoes[sugestoes.indexOf(h)]) : null;
      habilidadesState.sugestoes = restantes;
      renderSugestoes(restantes, decid);
      $("btnSkillSave").disabled = false;
      $("btnSkillSelAll").hidden = restantes.length < 2;
      const parteAuto = auto.length ? `🤖 Modelo de decisão salvou ${auto.length} sem perguntar. ` : "";
      $("skillSaveHint").textContent = parteAuto + (restantes.length
        ? `Revise as ${restantes.length} restante(s) e clique em 💾 Salvar selecionadas.`
        : "Nada ficou pendente de permissão.");
    } else {
      // Decisão por modelo desligada: tudo passa por aprovação manual.
      $("btnSkillSave").disabled = false;
      $("btnSkillSelAll").hidden = sugestoes.length < 2;
      $("skillSaveHint").textContent = `Sugestões: ${novas.length} nova(s) de ${sugestoes.length}. Marque as que quer salvar e clique em 💾 Salvar selecionadas.`;
    }
  } catch (e) {
    show("Falha ao gerar: " + e.message, "error");
  } finally {
    $("btnSkillGen").disabled = false;
  }
}

function wireHabilidades() {
  on("btnSkillCtx", lerContextoHabilidade);
  on("btnSkillGen", gerarHabilidades);
  on("btnSkillSave", async () => {
    const escolhidas = escolhidasDoPainel();
    if (!escolhidas.length) throw new Error("Marque pelo menos uma habilidade para salvar.");
    await salvarHabilidades(escolhidas, { origem: state.raw?.url || "" });
    show(`${escolhidas.length} habilidade(s) salvas conforme sua escolha.`);
  });
  on("btnSkillSelAll", () => {
    for (const c of document.querySelectorAll("#skillSugestoes input[type=checkbox]")) c.checked = true;
  });
  on("btnSkillList", async () => {
    await carregarAcervo();
    renderAcervo();
  });
  on("btnSkillSync", async () => {
    const r = await listSkillsMestre();
    const nomes = (r.habilidades || []).slice(-3).map((h) => h.nome).join("; ");
    show((r.total || 0) + " habilidade(s) no Mestre" + (nomes ? " (últimas: " + nomes + ")" : ""));
  });
  on("btnSkillCopy", async () => {
    await copy(formatJson({ url: state.raw?.url, formato: habilidadesState.contexto?.formato, habilidades: habilidadesState.sugestoes }));
    show("JSON das sugestões copiado.");
  });
  on("btnSkillMd", () => {
    const lista = escolhidasDoPainel().length ? escolhidasDoPainel() : habilidadesState.sugestoes;
    const md = lista.map((h) => habilidadeMarkdown(h, { url: state.raw?.url || "" })).join("\n\n---\n\n");
    download(safeFileName(`habilidades-${state.raw?.host || "pagina"}`, "md"), md, "text/markdown;charset=utf-8");
  });
  carregarAcervo().then(renderAcervo).catch(() => {});
}

/* ---------- Memória local (IndexedDB + embeddings) ---------- */

/** Vetor da consulta; null se embeddings não estiverem disponíveis (cai para palavras). */
async function vetorDaConsulta(termo) {
  try {
    const [vetor] = await embedTextos([termo]);
    return Array.isArray(vetor) ? vetor : null;
  } catch {
    return null;
  }
}

function renderMemorias(memorias, info) {
  if (info !== undefined) $("memInfo").textContent = info;
  const box = $("memLista");
  box.replaceChildren();
  if (!memorias.length) {
    box.append(el("p", { class: "hint", text: "Nenhuma memória ainda. Adicione uma acima ou capture fatos do contexto da página." }));
    return;
  }
  for (const m of [...memorias].reverse()) {
    const card = el("div", { class: "card" });
    const excluir = el("button", { text: "🗑️", title: "Apagar memória", style: "float:right;padding:2px 6px" });
    excluir.addEventListener("click", async () => {
      await apagarMemoria(m.id);
      await renderMemoriaTudo();
      show("Memória apagada.");
    });
    const pontos = m.pontuacao > 0 ? ` · relevância ${Number(m.pontuacao).toFixed(2)}` : "";
    const meta = [
      m.criadoEm ? new Date(m.criadoEm).toLocaleString("pt-BR") : "—",
      m.origem ? String(m.origem).slice(0, 80) : "",
      m.vetor ? "🧲 com embedding" : "sem embedding",
      pontos,
    ].filter(Boolean).join(" · ");
    card.append(el("div", {}, [excluir, el("b", { text: m.texto })]));
    card.append(el("p", { class: "hint", text: meta, style: "margin:4px 0 0" }));
    box.append(card);
  }
}

async function renderMemoriaTudo() {
  const todas = await listarMemorias();
  renderMemorias(todas, `${todas.length} memória(s) · limite 200.` +
    (todas.length && todas.every((m) => !m.vetor) ? " Nenhuma com embedding — instale o modelo nas opções (`ollama pull nomic-embed-text`)." : ""));
  return todas;
}

function wireMemoria() {
  on("btnMemAdd", async () => {
    const texto = $("memTexto").value.trim();
    if (!texto) throw new Error("Escreva a memória antes de salvar.");
    const vetor = await vetorDaConsulta(texto);
    const r = await salvarMemoria({ texto, origem: "manual", vetor: vetor || undefined });
    $("memTexto").value = "";
    await renderMemoriaTudo();
    show(r.adicionada ? (vetor ? "Memória salva com embedding." : "Memória salva (sem embedding: Ollama offline ou modelo ausente).") : "Essa memória já existe no acervo.");
  });
  const buscar = async () => {
    const termo = $("memBusca").value.trim();
    const vetor = termo ? await vetorDaConsulta(termo) : null;
    const achadas = await buscarMemorias(termo, { vetor, k: Number($("memK").value) || 5 });
    const modo = vetor ? "🧲 semântica + palavras" : "palavras (sem embeddings)";
    renderMemorias(achadas, `${achadas.length} resultado(s) — busca por ${modo}.`);
  };
  on("btnMemBusca", buscar);
  $("memBusca").addEventListener("keydown", (e) => { if (e.key === "Enter") buscar().catch((er) => show(er.message, "error")); });
  on("btnMemCapturar", async () => {
    const raw = await getRaw(true);
    const fatos = extrairFatosMemoria(raw.text || "");
    if (!fatos.length) {
      show("Nenhum fato típico no contexto (frases começando com “lembre”, “prefiro”, “minha”…).", "error");
      return;
    }
    let salvas = 0, repetidas = 0;
    for (const fato of fatos) {
      const vetor = await vetorDaConsulta(fato);
      const r = await salvarMemoria({ texto: fato, origem: state.raw?.url || "contexto", vetor: vetor || undefined });
      if (r.adicionada) salvas += 1; else repetidas += 1;
    }
    await renderMemoriaTudo();
    show(`${salvas} memória(s) capturada(s), ${repetidas} já existente(s).`);
  });
  on("btnMemConsolidar", async () => {
    $("btnMemConsolidar").disabled = true;
    $("memInfo").textContent = "🧬 Rodando 2 modelos independentes: embeddings interpretam a memória total → resumo/decisão compacta…";
    try {
      const r = await consolidarMemoria();
      $("memRelatorio").hidden = false;
      $("memRelatorio").textContent = r.relatorioMd;
      $("btnMemRelBaixar").dataset.rel = r.relatorioMd;
      $("btnMemRelBaixar").disabled = false;
      show(`Consolidação concluída: ${r.compactadas} memória(s) compactada(s); peso ${r.antes.caracteres} → ${r.depois.caracteres} car.`);
      await renderMemoriaTudo();
    } catch (e) {
      $("memInfo").textContent = "";
      show("Falha na consolidação: " + e.message, "error");
    } finally {
      $("btnMemConsolidar").disabled = false;
    }
  });
  on("btnMemRelBaixar", () => {
    const rel = $("btnMemRelBaixar").dataset.rel;
    if (rel) download(`mestre-memoria-${new Date().toISOString().slice(0, 10)}.md`, rel, "text/markdown;charset=utf-8");
  });
  on("btnMemLimpar", async () => {
    const total = (await listarMemorias()).length;
    if (!total) throw new Error("A memória já está vazia.");
    if (!window.confirm(`Apagar as ${total} memória(s) deste navegador?`)) return;
    await limparMemorias();
    await renderMemoriaTudo();
    show("Memória limpa.");
  });
  renderMemoriaTudo().catch(() => {});
}

/* ---------- Segurança: VirusTotal ---------- */

function wireSeguranca() {
  on("btnVtUseTab", async () => {
    if (!state.tab?.url) throw new Error("Nenhuma aba alvo.");
    $("vtUrl").value = state.tab.url;
    show("Link da aba preenchido.");
  });
  on("btnVtCheck", async () => {
    const alvo = $("vtUrl").value.trim();
    if (!isAnalyzableUrl(alvo)) throw new Error("Informe um link http(s) válido.");
    // Permissão opcional para o domínio do VirusTotal (concedida uma única vez).
    if (!await requestHostPermission("https://www.virustotal.com")) {
      throw new Error("Permissão para falar com o VirusTotal não foi concedida.");
    }
    const settings = await getSettings();
    const box = $("vtVerdict");
    box.hidden = false;
    box.replaceChildren(el("p", { class: "hint", text: "Consultando o VirusTotal…" }));
    const r = await virusTotalUrl(alvo, { apiKey: settings.virustotalApiKey });
    renderVerdict(r);
  });
  on("btnVtOpen", async () => {
    const url = $("btnVtOpen").dataset.gui;
    if (url) await chrome.tabs.create({ url });
  });
}

function renderVerdict(r) {
  const box = $("vtVerdict");
  const det = $("vtDetections");
  box.hidden = false;
  if (!r?.found) {
    box.replaceChildren(el("p", { class: "hint", text: r?.message || "Sem dados no VirusTotal para este link." }));
    det.replaceChildren();
    $("btnVtOpen").disabled = true;
    return;
  }
  const cores = { malicious: "#f85149", suspicious: "#f0ad4e", harmless: "#3fb950", undetected: "#8b949e", timeout: "#8b949e" };
  const titulo = el("h3", { text: `${r.label} — ${r.ratio} motores` });
  titulo.style.color = cores[r.verdict] || "#e6edf3";
  box.replaceChildren(
    titulo,
    el("p", { class: "hint", text: `Maliciosos: ${r.stats.malicious} · Suspeitos: ${r.stats.suspicious} · Limpos: ${r.stats.harmless} · Não detectados: ${r.stats.undetected} · Pendentes: ${r.stats.timeout}` }),
    el("p", { class: "hint", text: r.lastAnalysis ? `Última análise: ${r.lastAnalysis.slice(0, 16).replace("T", " ")}` : "Sem data de análise." }),
    ...(r.title ? [el("p", { class: "hint", text: `Título da página: ${r.title}` })] : []),
  );
  if (r.guiUrl) {
    const b = $("btnVtOpen");
    b.disabled = false;
    b.dataset.gui = r.guiUrl;
  }
  if (r.verdict === "malicious" || r.verdict === "suspicious") {
    box.append(el("p", { class: "hint", text: "⚠️ Não abra este link nem informe dados pessoais/senhas. Se já acessou, troque as senhas usadas." }));
  }
  if (!r.detections?.length) {
    det.replaceChildren();
    return;
  }
  const tabela = el("table");
  const cab = el("tr");
  for (const t of ["Motor", "Categoria", "Detecção"]) cab.append(el("th", { text: t }));
  tabela.append(cab);
  for (const d of r.detections) {
    const tr = el("tr");
    tr.append(el("td", { text: d.engine }), el("td", { text: d.category === "malicious" ? "Malicioso" : "Suspeito" }), el("td", { text: d.result || "—" }));
    tabela.append(tr);
  }
  det.replaceChildren(tabela);
}

async function init() {
  wire();
  state.tab = await resolveTab();
  $("target").textContent = state.tab ? `Página: ${state.tab.title || state.tab.url}` : "Nenhuma aba alvo";
  const view = params.get("view") || "extrair";
  selectView(view);
  if (view === "json" && state.tab) doJsonView().catch(() => {});
  const op = params.get("op");
  if (view === "admin" && op) selectAdmin(op, true);
}

document.addEventListener("DOMContentLoaded", () => { init().catch((e) => show(e.message, "error")); });
