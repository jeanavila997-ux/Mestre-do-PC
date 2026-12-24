import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_OPS, EXTRACT_TYPES, INFO_OPS, SEARCH_ENGINES, THEMES, TOOL_VIEWS, adminConfirmationOk,
  adminNeedsConfirmation, buildMarkdownDocument, isAnalyzableUrl, markdownFileName, searchEngineUrl,
  vtDetections, vtGuiUrl, vtUrlId, vtVerdict,
  CHAVE_FAVORITOS, construirTemplate, coresDesignCss, filtrarFavoritos, normalizarFavoritos,
  buildPageSummary, buildThemeCss, canScriptUrl, extensionsPageUrl, findEmails, findPhones, findPrices,
  formatNoteText, isDefaultDesign, normalizeDesign, ordenarFavoritos, rowsForType, rowsToObjects, safeFileName, searchLines,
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
  assert.deepEqual(normalizeDesign({ theme: "hack", fontScale: 999, maxWidth: 10, hideAds: "sim" }),
    { theme: "nenhum", fontScale: 200, maxWidth: 480, hideAds: false, corFundo: "", corTexto: "", corLink: "" });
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
  for (const v of ["pesquisa", "markdown", "seguranca", "favoritos", "template", "tradutor"]) assert.ok(TOOL_VIEWS.includes(v), v);
  assert.equal(new Set(TOOL_VIEWS).size, TOOL_VIEWS.length, "sem view duplicada");
});

test("design: cores personalizadas do editor por site", () => {
  const cores = coresDesignCss({ corFundo: "#1A2B3C", corTexto: "#ABC", corLink: "#00d4ff" });
  assert.match(cores, /#1a2b3c/); // hex normalizado em minúsculas
  assert.match(cores, /#aabbcc/); // 3 dígitos expandido para 6
  assert.match(cores, /#00d4ff/);
  assert.match(cores, /background:#1a2b3c!important/);
  assert.match(cores, /color:#aabbcc!important/);
  assert.match(cores, /background-color:transparent/); // só com fundo + texto definidos
  assert.equal(coresDesignCss({}), "");
  assert.equal(coresDesignCss({ corFundo: "vermelho" }), "");
  assert.equal(coresDesignCss({ corFundo: "javascript:alert(1)" }), "");
  // cores viram CSS só quando marcadas; o resto do design segue
  const css = buildThemeCss({ theme: "escuro", corFundo: "#05080d", corTexto: "#cfefff" });
  assert.match(css, /invert\(/); // CSS do tema vem antes
  assert.match(css.slice(css.length - 400), /#cfefff/, "cores entram por cima do tema");
  assert.ok(coresDesignCss({ corLink: "#123456" }).split("\n").length === 1); // sem fundo+texto, sem regra transparente
  // cores personalizadas tiram o design da condição de padrão
  assert.equal(isDefaultDesign({ corFundo: "#123456" }), false);
  assert.equal(isDefaultDesign({ corLink: "#123456" }), false);
  assert.equal(isDefaultDesign({ corFundo: "lixo" }), true); // cor inválida não conta
  assert.deepEqual(normalizeDesign({ corFundo: " #ABCDEF ", corTexto: "#abc", corLink: "ruim" }),
    { theme: "nenhum", fontScale: 100, maxWidth: 0, hideAds: false, corFundo: "#abcdef", corTexto: "#aabbcc", corLink: "" });
});

test("favoritos: normalização com a forma do contrato (fav-<ts36>)", () => {
  assert.equal(CHAVE_FAVORITOS, "mestreFavoritos");
  const lista = normalizarFavoritos([
    { id: "fav-abcd123", url: "https://loja.example.com/x ", titulo: " Loja ", categoria: " trabalho ", criadoEm: "2026-12-23T10:00:00.000Z" },
    { url: "https://a.com", titulo: "", criadoEm: "lixo", id: "ruim" },
    { url: "chrome://settings", titulo: "Interna" },
    { url: "javascript:alert(1)" },
    null, "texto", { titulo: "sem url" },
    { url: "https://b.com", criadoEm: "2026-12-23T09:00:00.000Z" },
  ]);
  assert.equal(lista.length, 3);
  assert.deepEqual(lista[0], { id: "fav-abcd123", url: "https://loja.example.com/x", titulo: "Loja", categoria: "trabalho", criadoEm: "2026-12-23T10:00:00.000Z" });
  assert.match(lista[1].id, /^fav-[0-9a-z]+$/); // id gerado
  assert.equal(lista[1].criadoEm.startsWith("2026-") || lista[1].criadoEm.includes("T"), true, "criadoEm cai para agora");
  assert.equal(lista[1].titulo, "a.com", "título cai para o hostname");
  assert.equal(lista[2].titulo, "b.com");
  assert.equal(lista[2].categoria, "");
  assert.deepEqual(normalizarFavoritos("lixo"), []);
  assert.deepEqual(normalizarFavoritos([]), []);
});

test("favoritos: ordenação (recentes primeiro) e filtro por categoria/texto", () => {
  const lista = normalizarFavoritos([
    { id: "fav-a", url: "https://a.com", titulo: "A", categoria: "trabalho", criadoEm: "2026-12-01T00:00:00.000Z" },
    { id: "fav-c", url: "https://c.com", titulo: "C", categoria: "", criadoEm: "2026-12-23T00:00:00.000Z" },
    { id: "fav-b", url: "https://b.com", titulo: "B", categoria: "casa", criadoEm: "2026-12-10T00:00:00.000Z" },
  ]);
  assert.deepEqual(ordenarFavoritos(lista).map((f) => f.id), ["fav-c", "fav-b", "fav-a"]);
  assert.equal(ordenarFavoritos([]).length, 0);
  // ordenar não mexe na lista original
  assert.equal(lista[0].id, "fav-a");
  assert.deepEqual(filtrarFavoritos(lista, "trabalho").map((f) => f.id), ["fav-a"]);
  assert.deepEqual(filtrarFavoritos(lista, "casa").map((f) => f.id), ["fav-b"]);
  assert.deepEqual(filtrarFavoritos(lista, "c.com").map((f) => f.id), ["fav-c"]);
  assert.equal(filtrarFavoritos(lista, ".").length, 3, "termo curto casa com tudo que contém");
  assert.equal(filtrarFavoritos(lista, "").length, lista.length);
  assert.equal(filtrarFavoritos(lista, "nada-disso").length, 0);
});

test("template: builder monta HTML autônomo, limpa scripts e resume formulários", () => {
  const doc = construirTemplate({
    title: "Loja <Ávila>",
    url: "https://loja.example.com/produtos",
    body: [
      '<header><a href="https://loja.example.com/">Início</a></header>',
      "<script>alert(1)</script>",
      '<img src="https://loja.example.com/img/racao.png" alt="Ração">',
      '<p onclick="roubar()" class="texto">Ração de qualidade</p>',
      "<form action=\"https://loja.example.com/busca\" method=\"get\"><input name=\"q\" type=\"search\"></form>",
      "<style>.fugido{}</style>",
      "<link href=\"/css/fugido.css\" rel=\"stylesheet\">",
      "<b onmouseover='x()' title='ok'>destaque</b>",
    ].join("\n"),
    styles: [{ url: "https://cdn.example.com/t.css" }, { css: ".b{color:#123}" }, { url: "javascript:ruim()" }],
    forms: [{ acao: "https://loja.example.com/busca", metodo: "get", campos: [{ name: "q", tipo: "search" }] }],
  });
  assert.match(doc, /^<!doctype html>/i);
  assert.match(doc, /<base href="https:\/\/loja\.example\.com\/produtos" \/>/);
  assert.match(doc, /<title>Loja &lt;Ávila&gt;<\/title>/);
  assert.match(doc, /<link rel="stylesheet" href="https:\/\/cdn\.example\.com\/t\.css" \/>/);
  assert.match(doc, /<style>\n\.b\{color:#123\}\n<\/style>/);
  assert.match(doc, /Início/);
  assert.match(doc, /alt="Ração"/);
  assert.match(doc, /Formulário 1: GET https:\/\/loja\.example\.com\/busca Campos: q \(search\)/);
  // limpeza: nada de script, handler, javascript: ou CSS/link que já veio no body
  assert.doesNotMatch(doc, /<script|alert\(1\)|onerror|onclick|onmouseover|javascript:|\.fugido\{\}|fugido\.css/i);
  // corpo vazio / entrada mínima não quebra
  const vazio = construirTemplate({});
  assert.match(vazio, /<!-- corpo vazio -->/);
  assert.match(vazio, /<!-- Sem CSS detectado -->/);
  assert.doesNotMatch(vazio, /<base /);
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
