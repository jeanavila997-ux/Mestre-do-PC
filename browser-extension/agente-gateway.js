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
import { assinarReceibo, iniciarChaves } from "./bridge-crypto.js";
import { getSettings, fetchLocal } from "./settings.js";
import { runOperation, waitForJob } from "./mestre-api.js";
import { salvarMemoria, contarMemorias } from "./memory-db.js";
import { talvezConsolidar } from "./memory-consolidar.js";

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
  const { iniciarChaves, assinarReceibo, _ } = await import("./bridge-crypto.js");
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
  const { pageToMarkdown } = await import("./page-scripts.js");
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

const APPS = {
  notepad: { exe: "notepad.exe", exigeArquivo: true },
  explorer: { exe: "explorer.exe", exigeArquivo: false },
  vscode: { exe: "code.cmd", exigeArquivo: false },
};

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
  return { capability: id, riskLevel: capability.riskLevel, receibo: receibo?.id || null, resultado };
}

export { VALIDADE_RECEIBO_MS };
