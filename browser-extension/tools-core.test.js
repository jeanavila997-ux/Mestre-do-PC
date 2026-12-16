import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_OPS, EXTRACT_TYPES, INFO_OPS, SEARCH_ENGINES, THEMES, TOOL_VIEWS, adminConfirmationOk,
  adminNeedsConfirmation, buildMarkdownDocument, isAnalyzableUrl, markdownFileName, searchEngineUrl,
  vtDetections, vtGuiUrl, vtUrlId, vtVerdict,
  buildPageSummary, buildThemeCss, canScriptUrl, extensionsPageUrl, findEmails, findPhones, findPrices,
  formatNoteText, isDefaultDesign, normalizeDesign, rowsForType, rowsToObjects, safeFileName, searchLines,
  auditarArmazenamento, auditarSegurancaPagina, siteKey, summarizeCookies, summarizeStorageEntries, summaryPrompt, toCsv, tryParseJson,
} from "./tools-core.js";

const RAW = {
  title: "Loja Avila",
  url: "https://loja.example.com/produtos",
  lang: "pt-BR",
  meta: { description: "Ração" },
  text: "Fale com vendas@fazendaavila.com.br ou (68) 99999-1234. Ração 25kg R$ 189,90 e sal R$ 1.250,00. Não é telefone: 2026.",
  tables: [[["Produto", "Preço"], ["Ração", "R$ 189,90"]]],
  lists: [["um", "dois"]],
  links: [{ text: "Site", href: "https://example.com/" }],
  mailtos: ["contato@example.com"],
  tels: ["+55 68 3224-0000"],
  headings: [{ level: 1, text: "Produtos" }],
  images: 3,
};

test("extração: e-mails, telefones e preços", () => {
  assert.deepEqual(findEmails(RAW.text), ["vendas@fazendaavila.com.br"]);
  assert.deepEqual(findPhones(RAW.text), ["(68) 99999-1234"]);
  assert.deepEqual(findPrices(RAW.text), ["R$ 189,90", "R$ 1.250,00"]);
  assert.deepEqual(findEmails(""), []);
});

test("extração: rowsForType cobre todos os tipos", () => {
  for (const { id } of EXTRACT_TYPES) {
    const r = rowsForType(id, RAW);
    assert.ok(Array.isArray(r.headers) && r.headers.length > 0, id);
    assert.ok(r.rows.length > 0, `sem linhas para ${id}`);
  }
  assert.deepEqual(rowsForType("emails", RAW).rows, [["contato@example.com"], ["vendas@fazendaavila.com.br"]]);
  assert.deepEqual(rowsForType("tabelas", RAW).rows[1], ["Tabela 1", "Ração", "R$ 189,90"]);
  assert.throws(() => rowsForType("senhas", RAW), /inválido/);
  assert.deepEqual(rowsToObjects({ headers: ["a", "b"], rows: [["1"]] }), [{ a: "1", b: "" }]);
});

test("CSV: separador ;, aspas e proteção contra fórmula", () => {
  const csv = toCsv([["nome", "obs"], ["Ração; 25kg", 'diz "oi"'], ["=HYPERLINK(1)", "+1"]]);
  assert.equal(csv, 'nome;obs\r\n"Ração; 25kg";"diz ""oi"""\r\n\'=HYPERLINK(1);\'+1');
  assert.equal(toCsv([["a", null, 3]], "\t"), "a\t\t3");
});

test("JSON: parse, busca por linha e resumo da página", () => {
  assert.equal(tryParseJson('{"a":1}').ok, true);
  assert.equal(tryParseJson("<html>").ok, false);
  assert.equal(tryParseJson("{oops}").ok, false);
  assert.deepEqual(searchLines('{\n  "nome": "Jean",\n  "x": 1\n}', "JEAN"), [2]);
  assert.deepEqual(searchLines("abc", ""), []);
  const s = buildPageSummary({ ...RAW, generatedAt: "2026-11-21T06:00:00.000Z" });
  assert.equal(s.titulo, "Loja Avila");
  assert.equal(s.contagem.links, 1);
  assert.equal(s.contagem.imagens, 3);
  assert.ok(s.extraidos.emails.includes("vendas@fazendaavila.com.br"));
  assert.deepEqual(s.extraidos.precos, ["R$ 189,90", "R$ 1.250,00"]);
  assert.match(summaryPrompt(s), /pt-BR/);
  assert.ok(summaryPrompt(s, 50).length < 400);
});

test("design: temas, normalização e CSS só com regras", () => {
  for (const id of ["nenhum", "escuro", "jarvis", "leitura", "contraste"]) assert.ok(THEMES[id], id);
  assert.deepEqual(normalizeDesign({ theme: "hack", fontScale: 999, maxWidth: 10, hideAds: "sim" }), { theme: "nenhum", fontScale: 200, maxWidth: 480, hideAds: false });
  assert.equal(isDefaultDesign({}), true);
  assert.equal(buildThemeCss({}), "");
  const css = buildThemeCss({ theme: "jarvis", fontScale: 120, maxWidth: 800, hideAds: true });
  assert.match(css, /#00e5ff/);
  assert.match(css, /zoom:1\.2/);
  assert.match(css, /max-width:800px/);
  assert.match(css, /adsbygoogle/);
  assert.doesNotMatch(css, /<script|javascript:|expression\(/i);
});

test("design: chave por site e páginas que não aceitam script", () => {
  assert.equal(siteKey("https://a.com/x?y=1"), "https://a.com");
  assert.equal(siteKey("chrome://extensions"), null);
  assert.equal(siteKey("lixo"), null);
  assert.equal(canScriptUrl("https://site.com"), true);
  assert.equal(canScriptUrl("edge://settings"), false);
  assert.equal(canScriptUrl("https://chromewebstore.google.com/detail/x"), false);
});

test("modo dev: cookies só com nomes e storage sem valores", () => {
  const c = summarizeCookies("sessionid=SEGREDO; tema=escuro; _ga=GA1.2; tema=claro");
  assert.equal(c.total, 3);
  assert.deepEqual(c.nomes, ["sessionid (sensível)", "tema", "_ga"]);
  assert.doesNotMatch(JSON.stringify(c), /SEGREDO|escuro|GA1/);
  const st = summarizeStorageEntries([["token", 100], ["x", 0]]);
  assert.equal(st.total, 2);
  assert.deepEqual(st.nomes, ["token", "x"]);
  assert.equal(extensionsPageUrl("Mozilla/5.0 Chrome/140 Edg/140"), "edge://extensions");
  assert.equal(extensionsPageUrl("Mozilla/5.0 Chrome/140"), "chrome://extensions");
});

test("apps: nota formatada e nome de arquivo seguro", () => {
  const n = formatNoteText("Título", "https://x.com", "trecho");
  assert.match(n, /^📄 Título\nhttps:\/\/x\.com\n\n> trecho/);
  assert.equal(safeFileName("Ração: 25kg / R$", "csv"), "Racao-25kg-R.csv");
  assert.equal(safeFileName("", "json"), "pagina.json");
});

test("informações rápidas: diagnóstico somente-leitura, ids do catálogo", () => {
  const ids = new Set();
  for (const op of INFO_OPS) {
    assert.match(op.id, /^[a-z][a-z0-9_]+$/, op.id);
    assert.ok(!op.id.startsWith("admin_"), `${op.id} não deve usar prefixo admin_`);
    assert.ok(!ids.has(op.id), "id repetido " + op.id);
    ids.add(op.id);
    assert.ok(op.titulo.length > 3 && op.descricao.length > 15, op.id);
    assert.ok(op.icone.length > 0, op.id);
    // não pode colidir com o painel administrativo
    assert.equal(ADMIN_OPS.some((a) => a.id === op.id), false, `${op.id} duplicado em ADMIN_OPS`);
  }
});

test("administração: catálogo fixo, classes e confirmações", () => {
  const ids = new Set();
  for (const op of ADMIN_OPS) {
    assert.match(op.id, /^admin_[a-z_]+$/);
    assert.ok(!ids.has(op.id), "id repetido " + op.id);
    ids.add(op.id);
    assert.ok(["leitura", "execucao", "destrutiva"].includes(op.classe), op.id);
    assert.ok(["nenhuma", "simples", "dupla"].includes(op.confirmacao), op.id);
    assert.ok(op.descricao.length > 15, op.id);
    if (op.elevado) assert.notEqual(op.confirmacao, "nenhuma", `${op.id} eleva e precisa de confirmação`);
    if (op.classe === "destrutiva") assert.notEqual(op.confirmacao, "nenhuma", op.id);
  }
  for (const id of ["admin_reiniciar_pc", "admin_desligar_pc"]) {
    const op = ADMIN_OPS.find((o) => o.id === id);
    assert.equal(op.confirmacao, "dupla");
    assert.equal(adminConfirmationOk(op, { checked: true, typed: "" }), false);
    assert.equal(adminConfirmationOk(op, { checked: false, typed: op.palavra }), false);
    assert.equal(adminConfirmationOk(op, { checked: true, typed: op.palavra.toLowerCase() }), true);
  }
  const simples = ADMIN_OPS.find((o) => o.id === "admin_sfc_reparar");
  assert.equal(adminNeedsConfirmation(simples), true);
  assert.equal(adminConfirmationOk(simples, {}), false);
  assert.equal(adminConfirmationOk(simples, { checked: true }), true);
  const leitura = ADMIN_OPS.find((o) => o.id === "admin_defender_status");
  assert.equal(adminConfirmationOk(leitura, {}), true);
  assert.equal(adminConfirmationOk(null, { checked: true }), false);
  const texto = JSON.stringify(ADMIN_OPS);
  assert.doesNotMatch(texto, /Clear-RecycleBin|Lixeira será|DisableRealtimeMonitoring|EnableLUA|advfirewall/i);
});

test("temas: claro, escuro, preto, branco e sistema existem e geram CSS", () => {
  for (const id of ["claro", "escuro", "preto", "branco", "sistema"]) {
    assert.ok(THEMES[id], "tema ausente: " + id);
    assert.ok(THEMES[id].label.length > 2);
    assert.ok(THEMES[id].css.length > 20, "css vazio em " + id);
  }
  // sistema precisa respeitar a preferencia do SO
  assert.match(THEMES.sistema.css, /prefers-color-scheme:\s*dark/);
  assert.match(buildThemeCss({ theme: "sistema", fontScale: 100, maxWidth: 0 }), /prefers-color-scheme/);
  assert.match(buildThemeCss({ theme: "preto", fontScale: 100, maxWidth: 0 }), /#000/);
  assert.match(buildThemeCss({ theme: "branco", fontScale: 100, maxWidth: 0 }), /#fff/);
  assert.equal(buildThemeCss({ theme: "naoexiste", fontScale: 100, maxWidth: 0 }), "");
});

test("views do painel incluem pesquisa, markdown e seguranca", () => {
  for (const v of ["pesquisa", "markdown", "seguranca"]) assert.ok(TOOL_VIEWS.includes(v), v);
  assert.equal(new Set(TOOL_VIEWS).size, TOOL_VIEWS.length, "sem view duplicada");
});

test("markdown: documento, nome de arquivo e escape", () => {
  const doc = buildMarkdownDocument({
    title: "Receita de bolo", url: "https://exemplo.com/r", body: "# Ingredientes\n\n- 3 ovos",
    generatedAt: "2026-12-05T00:00:00.000Z",
  });
  assert.match(doc, /^# Receita de bolo/);
  assert.match(doc, /Fonte: https:\/\/exemplo\.com\/r/);
  assert.match(doc, /Extraído em: 2026-12-05T00:00:00\.000Z/);
  assert.match(doc, /- 3 ovos/);
  assert.equal((doc.match(/\n{3,}/g) || []).length, 0, "nao deve ter 3+ quebras seguidas");

  assert.equal(markdownFileName("Ação & Cia — Página!"), "acao-cia-pagina.md");
  assert.equal(markdownFileName("", "https://site.com/x"), "site-com.md");
  assert.equal(markdownFileName("", ""), "pagina.md");

  assert.equal(buildMarkdownDocument({ title: "", url: "", body: "" }).includes("Página sem título"), true);
});

test("pesquisa: URL por motor, sem injecao no termo", () => {
  assert.equal(searchEngineUrl("google", "gato e cachorro"), "https://www.google.com/search?q=gato%20e%20cachorro");
  assert.match(searchEngineUrl("duck", "a b"), /^https:\/\/duckduckgo\.com\/\?q=a%20b$/);
  assert.equal(searchEngineUrl("google", "  "), "");
  assert.equal(searchEngineUrl("naoexiste", "x"), SEARCH_ENGINES.duck.url + "x");
  // caracteres perigosos precisam sair codificados, nunca crus
  const u = searchEngineUrl("bing", "<script>alert(1)</script>");
  assert.equal(u.includes("<script>"), false);
});

test("VirusTotal: veredito, deteccoes e id base64url", () => {
  const malicioso = vtVerdict({
    last_analysis_stats: { malicious: 7, suspicious: 2, harmless: 60, undetected: 5, timeout: 1 },
    reputation: -42, last_final_url: "https://mal.com/x", title: "Mal",
    last_analysis_date: 1700000000,
  });
  assert.equal(malicioso.verdict, "malicious");
  assert.equal(malicioso.label, "Malicioso");
  assert.equal(malicioso.ratio, "9/75");
  assert.equal(malicioso.stats.total, 75);
  assert.equal(malicioso.reputation, -42);
  assert.equal(malicioso.lastAnalysis.startsWith("2023-11-1"), true);

  assert.equal(vtVerdict({ last_analysis_stats: { harmless: 70, undetected: 5 } }).verdict, "harmless");
  assert.equal(vtVerdict({ last_analysis_stats: { suspicious: 1, harmless: 70 } }).verdict, "suspicious");
  assert.equal(vtVerdict({ last_analysis_stats: { undetected: 70 } }).verdict, "undetected");
  assert.equal(vtVerdict({}).verdict, "undetected");

  const det = vtDetections({
    "B-Kaspersky": { category: "malicious", result: "Phishing" },
    "A-Sophos": { category: "malicious", result: "Mal/Phish" },
    "C-Foo": { category: "suspicious", result: "Susp" },
    "D-Limpo": { category: "harmless" },
    "E-Undetected": { category: "undetected" },
  }, 10);
  assert.equal(det.length, 3, "so malicioso/suspeito");
  assert.deepEqual(det.map((d) => d.engine), ["A-Sophos", "B-Kaspersky", "C-Foo"], "maliciosos primeiro, depois alfabetico");

  assert.equal(vtUrlId("https://a.com"), "aHR0cHM6Ly9hLmNvbS8", "URL normalizada como no VT");
  assert.equal(vtUrlId("https://a.com/"), vtUrlId("https://a.com"), "id estavel");
  assert.equal(vtGuiUrl("https://a.com"), "https://www.virustotal.com/gui/url/aHR0cHM6Ly9hLmNvbS8");
  assert.equal(vtGuiUrl("javascript:alert(1)"), "");
  assert.equal(vtGuiUrl("nao-e-url"), "");
});

test("VirusTotal: so aceita http(s) para analise", () => {
  assert.equal(isAnalyzableUrl("https://a.com/x"), true);
  assert.equal(isAnalyzableUrl("http://127.0.0.1:7777/"), true);
  for (const ruim of ["javascript:alert(1)", "data:text/html,x", "file:///C:/x", "chrome://settings", "nao-e-url", ""]) {
    assert.equal(isAnalyzableUrl(ruim), false, ruim);
  }
});

// ---- auditoria azul (passiva) ----
const PAGINA_BOA = {
  https: true, headersLidos: true,
  headers: { "content-security-policy": "default-src 'self'", "strict-transport-security": "max-age=31536000", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" },
  mista: [], formsSenha: [{ acaoHttp: false }], scriptsTerceiros: [{ host: "cdn.exemplo.com", semSri: false }],
  iframesSemSandbox: 0, blankSemNoopener: 0, cookieNomes: ["tema"], localStorage: [{ nome: "tema", tamanho: 4, pareceJwt: false }], sessionStorage: [],
};

test("auditarSegurancaPagina: página bem configurada não gera achados", () => {
  assert.deepEqual(auditarSegurancaPagina(PAGINA_BOA), []);
});

test("auditarSegurancaPagina: aponta os problemas por severidade, alta primeiro", () => {
  const ruim = {
    https: false, headersLidos: true, headers: { "x-powered-by": "Express" },
    mista: [], formsSenha: [{ acaoHttp: true }], scriptsTerceiros: [{ host: "cdn.x.com", semSri: true }],
    iframesSemSandbox: 2, blankSemNoopener: 3, cookieNomes: ["PHPSESSID", "tema"],
    localStorage: [{ nome: "auth", tamanho: 900, pareceJwt: true }, { nome: "apiKey", tamanho: 40, pareceJwt: false }], sessionStorage: [],
  };
  const r = auditarSegurancaPagina(ruim);
  const ids = r.map((a) => a.id);
  for (const id of ["sem-https", "senha-em-http", "sem-csp", "sem-clickjacking", "script-sem-sri", "iframe-sem-sandbox", "blank-sem-noopener", "x-powered-by", "jwt-no-storage", "segredo-no-storage", "cookie-sessao-legivel"]) {
    assert.ok(ids.includes(id), `faltou ${id}`);
  }
  assert.equal(ids.includes("sem-hsts"), false, "HSTS só vale em https");
  const ordem = { alta: 0, media: 1, baixa: 2, info: 3 };
  for (let i = 1; i < r.length; i++) assert.ok(ordem[r[i - 1].severidade] <= ordem[r[i].severidade]);
  for (const a of r) assert.ok(a.titulo && a.detalhe && a.correcao, a.id);
});

test("auditarSegurancaPagina: conteúdo misto, CSP fraca e cabeçalhos não lidos", () => {
  const mista = auditarSegurancaPagina({ ...PAGINA_BOA, mista: ["img a.com"], headers: { ...PAGINA_BOA.headers, "content-security-policy": "script-src 'self' 'unsafe-inline'" } });
  assert.deepEqual(mista.map((a) => a.id).sort(), ["conteudo-misto", "csp-fraca"]);
  const semCab = auditarSegurancaPagina({ ...PAGINA_BOA, headersLidos: false, headers: {} });
  assert.deepEqual(semCab.map((a) => a.id), ["cabecalhos-nao-lidos"]);
});

test("auditarArmazenamento: nunca repete valores, só nomes", () => {
  const f = auditarArmazenamento({ localStorage: [{ nome: "sessionToken", tamanho: 300, pareceJwt: true }], cookieNomes: [] });
  assert.equal(f.length, 1);
  assert.match(f[0].detalhe, /sessionToken/);
  assert.equal(JSON.stringify(f).includes("eyJ"), false);
});
