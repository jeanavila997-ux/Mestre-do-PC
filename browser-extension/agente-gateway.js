/**
 * Gateway do "browser-agent.local": recebe (id da capability, args) e decide:
 *   low (Perception/Memory) ......... executou direto no navegador
 *   medium/high (Interaction/Bridge)  só executa com receibo Ed25519 validado
 *                                     pelo Mestre (v10/bridge-routes.js).
 * Nenhuma ferramenta aqui roda PowerShell livre: bridge usa rotas fechadas do
 * launcher; run_local_tool usa a whitelist do Mestre via /run (job + auditoria).
 */

import {
  buscarCapability, canonicalArgs, exigeAprovacao, hashDeArgs, validaEntrada,
} from "./capabilities.js";
import { getSettings, fetchLocal } from "./settings.js";
import { runOperation, waitForJob, askMestreAI } from "./mestre-api.js";
import { salvarMemoria, contarMemorias } from "./memory-db.js";
import { talvezConsolidar } from "./memory-consolidar.js";
import { baixarComPasta } from "./downloads.js";

const VALIDADE_RECEIBO_MS = 10 * 60 * 1000;

/* ---------- low-level: fala com o Mestre ---------- */

async function launcherPOST(caminho, corpo, timeoutMs = 15000) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const res = await fetchLocal(settings.launcherUrl + caminho, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Mestre-Client": "browser-extension", "X-Mestre-Extension-Token": settings.extensionToken },
    body: JSON.stringify(corpo),
  }, timeoutMs);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* ---------- camada de aprovação ---------- */

/** 1. Chaves → 2. assina → 3. Mestre valida (e registra a chave pública na 1ª vez). */
export async function aprovarComReceibo(acao, args, { confirmado = false } = {}) {
  if (!confirmado) throw new Error(`"${acao}" exige aprovação humana: confirme o receibo antes de executar.`);
  const { iniciarChaves } = await import("./bridge-crypto.js");
  const chaves = await iniciarChaves();
  const argsHash = await hashDeArgs(args);
  const receibo = await assinarReceibo(acao, argsHash);
  return launcherPOST("/bridge/receibo", { receibo, publicKeyJwk: chaves.publicKeyJwk, argsHash, acao });
}

/* ---------- Perception (low) ---------- */

async function lerAba() {
  const [aba] = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: "normal" });
  if (!aba?.id) throw new Error("Nenhuma aba ativa para atuar.");
  if (!/^(https?):/.test(aba.url || "")) throw new Error("Página interna não é acessível (só http/https).");
  return aba;
}

async function injetarNaAba(aba, func, args = []) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func, args });
  return r?.result;
}

async function h_read_semantic(args) {
  const aba = await lerAba();
  const modo = args.mode || "main_content";
  if (modo === "summary") {
    // resumo leve: título, url e primeiros 1500 caracteres visíveis
    const texto = await injetarNaAba(aba, () => String(document.body?.innerText || "").slice(0, 1500)) || "";
    return { titulo: aba.title, url: aba.url, modo, texto };
  }
  const cru = await injetarNaAba(aba, () => ({
    titulo: document.title, url: location.href, lang: document.documentElement.lang || "",
    texto: String(document.body?.innerText || "").slice(0, 20000),
  }));
  if (!cru) throw new Error("Não consegui ler o conteúdo principal.");
  return { titulo: cru.titulo, url: cru.url, modo, conteudo: cru.texto, nota: "use browser.read_semantic via painel Ferramentas → Markdown para a conversão completa" };
}

async function h_get_selection() {
  const aba = await lerAba();
  const selecao = await injetarNaAba(aba, () => String(window.getSelection?.() || "").trim()) || "";
  return { selecao, tamanho: selecao.length, url: aba.url };
}

async function h_capture_metadata() {
  const aba = await lerAba();
  const meta = await injetarNaAba(aba, () => {
    const pega = (sel, attr = "content") => document.querySelector(sel)?.getAttribute(attr) || "";
    return {
      description: pega('meta[name="description"]'),
      keywords: pega('meta[name="keywords"]'),
      ogTitle: pega('meta[property="og:title"]'),
      canonical: pega('link[rel="canonical"]', "href"),
    };
  }) || {};
  return { url: aba.url, titulo: aba.title, favicon: aba.favIconUrl || "", ...meta };
}

/* ---------- Interaction (medium) ---------- */

async function h_inject_text(args) {
  const aba = await lerAba();
  const r = await injetarNaAba(aba, (seletor, texto) => {
    const el = document.querySelector(seletor);
    if (!el) return { ok: false, erro: `seletor não encontrado: ${seletor}` };
    if (!/^(INPUT|TEXTAREA)$/.test(el.tagName)) return { ok: false, erro: `esperava INPUT/TEXTAREA, achei ${el.tagName} (seleção de outros elementos é vetada)` };
    el.value = texto;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return { ok: true, seletor, tamanho: texto.length };
  }, [args.selector, String(args.text)]);
  if (!r?.ok) throw new Error(r?.erro || "Falha ao injetar texto.");
  return { ...r, url: aba.url };
}

async function h_click_element(args) {
  const aba = await lerAba();
  const r = await injetarNaAba(aba, (seletor) => {
    const el = document.querySelector(seletor);
    if (!el) return { ok: false, erro: `seletor não encontrado: ${seletor}` };
    const rotulo = el.innerText || el.value || el.getAttribute("aria-label") || el.tagName;
    el.click();
    return { ok: true, seletor, elemento: String(rotulo).slice(0, 80) };
  }, [args.selector]);
  if (!r?.ok) throw new Error(r?.erro || "Falha ao clicar.");
  return { ...r, url: aba.url };
}

/* ---------- Bridge (high/medium) ---------- */

async function h_save_local_file(args) {
  return launcherPOST("/bridge/salvar-arquivo", {
    caminho: args.path, conteudo: args.content, formato: args.format,
  }, 20000);
}

async function h_run_local_tool(args) {
  const job = await runOperation(args.tool_id, args.arguments ? { args: args.arguments } : undefined);
  const st = await waitForJob(job.jobId, { timeoutMs: 120000 });
  return { tool: args.tool_id, jobId: job.jobId, state: st.state, exitCode: st.exitCode ?? null, output: String(st.output || "").slice(0, 8000) };
}

/* ---------- Agentes & omp (medium) ---------- */

async function h_agent_session_omp(args = {}) {
  const acao = String(args.acao || "status");
  if (acao === "status") {
    const job = await runOperation("agentes_status_omp");
    const st = await waitForJob(job.jobId, { timeoutMs: 60000 });
    return { acao, jobId: job.jobId, state: st.state, output: String(st.output || "").slice(0, 4000) };
  }
  if (acao === "skills") {
    const job = await runOperation("agentes_habilidades_listar");
    const st = await waitForJob(job.jobId, { timeoutMs: 60000 });
    return { acao, jobId: job.jobId, state: st.state, output: String(st.output || "").slice(0, 4000) };
  }
  if (acao === "broadcast") {
    const msg = String(args.mensagem || "").trim();
    if (!msg) throw new Error("Informe 'mensagem' para o broadcast.");
    if (msg.length > 1500) throw new Error("Mensagem acima de 1500 caracteres.");
    const job = await runOperation("agentes_mensagem_broadcast", { mensagem: msg });
    const st = await waitForJob(job.jobId, { timeoutMs: 60000 });
    return { acao, jobId: job.jobId, state: st.state, output: String(st.output || "").slice(0, 2000) };
  }
  if (acao === "prompt") {
    const p = String(args.prompt || "").trim();
    if (!p) throw new Error("Informe 'prompt'.");
    if (p.length > 600) throw new Error("Prompt acima de 600 caracteres.");
    const job = await runOperation("agentes_prompt_omp", { prompt: p });
    const st = await waitForJob(job.jobId, { timeoutMs: 120000 });
    return { acao, jobId: job.jobId, state: st.state, exitCode: st.exitCode ?? null, output: String(st.output || "").slice(0, 8000) };
  }
  throw new Error(`acao inválida: ${acao}`);
}

async function h_open_local_app(args) {
  return launcherPOST("/bridge/abrir", { app: args.app_name, alvo: args.target }, 20000);
}

/* ---------- Memory (low) ---------- */

async function h_store_web_fact(args) {
  const texto = String(args.fact).trim();
  if (!texto) throw new Error("Fato vazio.");
  const vetor = null; // embeddings entram no reindex/consolidação
  const r = await salvarMemoria({ texto, origem: args.source_url, vetor });
  const contador = await contarMemorias();
  if (r.adicionada) { try { await talvezConsolidar(); } catch { /* segue */ } }
  return { memorizado: r.adicionada, motivo: r.adicionada ? "novo fato" : r.motivo, contador };
}

/* ---------- Produtividade (27/12) — relatório, links, resumo, preço, mudanças ---------- */

async function h_gerar_relatorio(args = {}) {
  const aba = await lerAba();
  const dados = await injetarNaAba(aba, () => {
    const pega = (sel, attr = "content") => document.querySelector(sel)?.getAttribute(attr) || "";
    const links = [...document.querySelectorAll("a[href]")];
    const hostAqui = location.hostname.replace(/^www\./, "");
    let internos = 0; const externos = [];
    const dominio = (u) => { try { return new URL(u, location.href).hostname.replace(/^www\./, ""); } catch { return ""; } };
    for (const a of links) { const h = dominio(a.href); if (h === hostAqui) internos++; else externos.push({ url: a.href, texto: (a.innerText || "").trim().slice(0, 80), host: h }); }
    return {
      titulo: document.title, url: location.href, descricao: pega('meta[name="description"]'),
      headings: [...document.querySelectorAll("h1,h2,h3")].slice(0, 30).map((h) => `${h.tagName.toLowerCase()}: ${(h.innerText || "").trim()}`),
      totais: { links: links.length, internos, externos: externos.length, imagens: document.images.length, tabelas: document.querySelectorAll("table").length },
      externos: externos.slice(0, 25),
      texto: String(document.body?.innerText || "").slice(0, 6000),
      geradoEm: new Date().toISOString(),
    };
  });
  if (!dados) throw new Error("Não consegui extrair dados da página.");
  const md = [
    `# Relatório — ${dados.titulo}`, `URL: ${dados.url}`, `Gerado: ${dados.geradoEm} pelo Mestre do PC (extensão)`, "",
    dados.descricao ? `> ${dados.descricao}` : null, "",
    `## Panorama`,
    `- Links: ${dados.totais.links} (${dados.totais.internos} internos, ${dados.totais.externos} externos)`,
    `- Imagens: ${dados.totais.imagens} · Tabelas: ${dados.totais.tabelas} · Headings: ${dados.headings.length}`, "",
    `## Estrutura de títulos`, ...dados.headings.map((h) => `- ${h}`), "",
    `## Texto principal (amostra)`, "", dados.texto, "",
    `## Links externos (amostra)`, ...dados.externos.map((l) => `- ${l.texto || l.url} — ${l.url}`),
  ].filter((x) => x !== null).join("\n");
  let resumoIA = "";
  if (args.comResumoIA !== false) {
    resumoIA = await askMestreAI(`Resuma em até 10 bullets (pt-BR) os pontos centrais desta página:\n\nTítulo: ${dados.titulo}\nURL: ${dados.url}\n\n${dados.texto.slice(0, 4000)}`)
      .catch((e) => `(resumo IA indisponível: ${e.message})`);
  }
  const nome = `relatorio-${(String(aba.title || "pagina").replace(/[^\w\- ]+/g, "")).slice(0, 60) || "pagina"}-${Date.now()}.md`;
  const caminho = await baixarComPasta(nome, md, "text/markdown;charset=utf-8");
  return { arquivo: caminho, caracteres: md.length, resumoIA, totais: dados.totais, url: dados.url };
}

async function h_organizar_links(args = {}) {
  const aba = await lerAba();
  const dados = await injetarNaAba(aba, () => {
    const grupos = new Map();
    for (const a of document.querySelectorAll("a[href]")) {
      let u; try { u = new URL(a.href, location.href); } catch { continue; }
      if (!/^https?:$/.test(u.protocol)) continue;
      const host = u.hostname.replace(/^www\./, "");
      const chave = `${host}${u.pathname.replace(/\/$/, "").split("/").slice(0, 2).join("/")}`;
      if (!grupos.has(chave)) grupos.set(chave, { host, qtd: 0, amostra: (a.innerText || u.pathname).trim().slice(0, 70) || u.pathname });
      grupos.get(chave).qtd += 1;
    }
    return { url: location.href, titulo: document.title, total: document.querySelectorAll("a[href]").length, grupos: [...grupos.values()].sort((x, y) => y.qtd - x.qtd) };
  });
  if (!dados) throw new Error("Não consegui organizar os links.");
  const md = [`# Links organizados — ${dados.titulo}`, `${dados.grupos.length} grupos · ${dados.total} links`, ""].concat(dados.grupos.map((g) => `- **${g.host}** (${g.qtd}) — ex.: ${g.amostra}`)).join("\n");
  let salvoEm = null;
  if (args.salvar) salvoEm = await baixarComPasta(`links-${(String(aba.title || "pagina")).slice(0, 50) || "pagina"}-${Date.now()}.md`, md, "text/markdown;charset=utf-8");
  return { gruposCount: dados.grupos.length, totalLinks: dados.total, grupos: dados.grupos.slice(0, 40), url: dados.url, titulo: dados.titulo, ...(salvoEm ? { salvoEm } : {}) };
}

async function h_monitor_precos(args = {}) {
  const acao = String(args.acao || "verificar");
  const aba = await lerAba();
  const captura = await injetarNaAba(aba, () => {
    const normaliza = (t) => {
      t = t.trim();
      let m = /^\s*(?:R\$|BRL)\s?([\d.]+)(?:,(\d{1,2}))?$/.exec(t);
      if (m) return { valor: Number(m[1].replace(/\./g, "") + "." + (m[2] || "00")), moeda: "BRL" };
      m = /^\s*(?:US\$|\$|USD)\s?([\d,]+)(?:\.(\d{2}))?$/.exec(t);
      if (m) return { valor: Number(m[1].replace(/,/g, "") + "." + (m[2] || "00")), moeda: "USD" };
      m = /^\s*(?:€|EUR)\s?([\d.]+)(?:,(\d{2}))?$/.exec(t);
      if (m) return { valor: Number(m[1].replace(/\./g, "") + "." + (m[2] || "00")), moeda: "EUR" };
      return null;
    };
    const achados = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (!el.childElementCount && el.offsetParent) {
        const txt = (el.innerText || "").trim();
        if (txt && txt.length <= 30) { const p = normaliza(txt); if (p && p.valor > 0.5) achados.push({ preco: p.valor, moeda: p.moeda, texto: txt }); }
      }
    }
    return { url: location.href, titulo: document.title, precos: achados.slice(0, 50), capturado: new Date().toISOString() };
  });
  if (!captura) throw new Error("Não consegui capturar preços.");
  if (!captura.precos.length) throw new Error("Nenhum preço reconhecido na página (padrões R$/US$/€).");
  const chave = `monitorPrecos:${aba.url.split("#")[0]}`;
  const antigo = (await chrome.storage.local.get(chave))[chave] || null;
  await chrome.storage.local.set({ [chave]: captura });
  let variacaoPct = null;
  if (antigo && antigo.precos?.length) {
    const media = (lista) => lista.reduce((s, x) => s + x.preco, 0) / lista.length;
    const antes = media(antigo.precos), agora = media(captura.precos);
    variacaoPct = Math.round(((agora - antes) / antes) * 10000) / 100;
  }
  if (variacaoPct !== null && Math.abs(variacaoPct) >= (args.limitePct ?? 1)) {
    try {
      await chrome.notifications.create({
        type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: "Mestre do PC — preço mudou",
        message: `${aba.title}: ${variacaoPct > 0 ? "+" : ""}${variacaoPct}% na média dos preços monitorados.`,
      });
    } catch { /* sem notificação segue */ }
  }
  return { acao, url: aba.url, primeiraCaptura: !antigo, precos: captura.precos.length, variacaoPct, anterior: antigo?.capturado || null, moeda: captura.precos[0]?.moeda };
}

async function h_watch_changes(args = {}) {
  const acao = String(args.acao || "status");
  const aba = await lerAba();
  const resultado = await injetarNaAba(aba, (acao) => {
    const st = window.__mestreWatch;
    if (acao === "status") return st ? { ativo: !!st.obs, mutacoes: st.contagem, desde: st.desde, ultimo: st.ultimo || null } : { ativo: false, mutacoes: 0 };
    if (acao === "parar") {
      if (st?.obs) st.obs.disconnect();
      const res = st ? { mutacoes: st.contagem, desde: st.desde, ate: new Date().toISOString() } : null;
      window.__mestreWatch = null;
      return { parado: true, ...res };
    }
    if (st?.obs) return { jaAtivo: true, mutacoes: st.contagem, desde: st.desde };
    const estado = { contagem: 0, desde: new Date().toISOString(), ultimo: null };
    const obs = new MutationObserver((lista) => { estado.contagem += lista.length; estado.ultimo = new Date().toISOString(); });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: false });
    window.__mestreWatch = { obs, contagem: estado.contagem, desde: estado.desde, ultimo: null, limiar: 200 };
    return { iniciado: true, mutacoes: 0 };
  }, acao);
  if (!resultado) throw new Error("Não consegui operar o observador de mudanças.");
  if (acao !== "iniciar" && resultado.mutacoes > 0 && args.notificar) {
    try {
      await chrome.notifications.create({
        type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: "Mestre do PC — mudanças na página",
        message: `${resultado.mutacoes} mudanças detectadas em ${aba.title}.`,
      });
    } catch { /* segue */ }
  }
  return { ...resultado, acao, url: aba.url };
}

async function h_resumo_pagina(args = {}) {
  const aba = await lerAba();
  const texto = await injetarNaAba(aba, () => String(document.body?.innerText || "").slice(0, 9000));
  if (!texto || texto.length < 20) throw new Error("Página sem texto suficiente para resumir.");
  const resumo = await askMestreAI(`Resuma esta página em pt-BR, em até 12 bullets, com os pontos centrais:\n\nTítulo: ${aba.title}\nURL: ${aba.url}\n\n${texto}`);
  return { resumo, url: aba.url, titulo: aba.title };
}

const HANDLERS = {
  "browser.read_semantic": h_read_semantic,
  "browser.get_selection": h_get_selection,
  "browser.capture_metadata": h_capture_metadata,
  "browser.inject_text": h_inject_text,
  "browser.click_element": h_click_element,
  "bridge.save_local_file": h_save_local_file,
  "bridge.run_local_tool": h_run_local_tool,
  "bridge.open_local_app": h_open_local_app,
  "memory.store_web_fact": h_store_web_fact,
  "agent.session.omp": h_agent_session_omp,
  "browser.gerar_relatorio": h_gerar_relatorio,
  "browser.organizar_links": h_organizar_links,
  "browser.resumo_pagina": h_resumo_pagina,
  "browser.monitor_precos": h_monitor_precos,
  "browser.watch_changes": h_watch_changes,
};

/* ---------- entrada única do gateway ---------- */

/**
 * Executa uma capability. Para medium/high é obrigatório:
 *   { aprovado: true }  — o usuário conferiu os args e confirmou na interface
 *                         (a assinatura Ed25519 é gerada aqui e validada pelo Mestre).
 */
export async function executarCapability(id, args = {}, { aprovado = false } = {}) {
  const capability = buscarCapability(id);
  if (!capability) throw new Error(`Capability desconhecida: ${id}`);
  const erros = validaEntrada(capability, args);
  if (erros.length) throw new Error("Args inválidos: " + erros.join("; "));
  let receibo = null;
  if (exigeAprovacao(capability)) {
    receibo = await aprovarComReceibo(id, args, { confirmado: aprovado === true });
  }
  const handler = HANDLERS[id];
  if (!handler) throw new Error(`Capability sem handler local: ${id}`);
  const resultado = await handler(args);
  // O objeto do receibo não tem id; reporte só se foi emitido e validado.
  return { capability: id, riskLevel: capability.riskLevel, receibo: Boolean(receibo), resultado };
}

export { VALIDADE_RECEIBO_MS };
