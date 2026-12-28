import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { OperationRegistry } from "../v10/operation-registry.js";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const source = read("../v10/chat-integrado/ollama-model-menu.js");
const html = read("../v10/index.html");
const catalog = JSON.parse(read("../v10/allowed-operations.json"));
const registry = new OperationRegistry(catalog);
const context = vm.createContext({});
vm.runInContext(source, context);
const menu = context.MestreOllamaMenu;

function fragment(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Trecho não encontrado: ${start}`);
  return html.slice(from, to);
}

test("179 famílias têm funções, capacidades e tamanhos sem duplicação", () => {
  assert.equal(menu.models.length, 179);
  assert.equal(new Set(menu.models.map((m) => m.name)).size, 179);
  for (const model of menu.models) {
    assert.match(model.name, /^[a-z0-9][a-z0-9._-]*$/);
    assert.ok(model.description.length > 15, model.name);
    assert.ok(model.capabilities.length > 0 && model.capabilities.every(Boolean), model.name);
    assert.ok(model.sizes.length > 0, model.name);
    for (const size of model.sizes) assert.match(size, /^[a-z0-9][a-z0-9._-]*$/);
  }
});

test("contrato: toda variante do menu resolve nos dois caminhos da whitelist", () => {
  assert.equal(registry.validate().ok, true);
  const operation = registry.getById("ollama_pull_menu_catalogo");
  assert.equal(operation.destructive, true);
  for (const model of menu.models) {
    for (const tag of model.sizes) {
      const modelo = `${model.name}:${tag}`;
      const result = registry.resolve({ id: operation.id, params: { modelo } });
      assert.equal(result.cmd, `ollama pull ${modelo}`, modelo);
      assert.equal(result.destructive, true);
      const literal = registry.resolve({ cmd: `ollama pull ${modelo}` });
      assert.ok(!literal.error, modelo);
    }
  }
  // A regex é exatamente o produto das famílias com SUAS tags, não uma lista aberta.
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expected = "^(?:" + menu.models.map((m) => escape(m.name) + ":(?:" + m.sizes.map(escape).join("|") + ")").join("|") + ")$";
  assert.equal(operation.params.modelo, expected);
});

test("contrato: novo template bloqueia famílias/tags não listadas, cloud e injeção", () => {
  const scopedRegistry = new OperationRegistry({ operations: [], templates: [registry.getById("ollama_pull_menu_catalogo")] });
  for (const modelo of ["desconhecido:4b", "qwen3.5:999b", "qwen3.5:cloud", "qwen3.5:latest", "qwen3X5:4b", "-help", "qwen3.5:4b; calc", "qwen3.5:4b\ncalc", "qwen3.5:4b$(calc)", "qwen3.5:4b'"]) {
    assert.ok(scopedRegistry.resolve({ id: "ollama_pull_menu_catalogo", params: { modelo } }).error, modelo);
    assert.ok(scopedRegistry.resolve({ cmd: "ollama pull " + modelo }).error, modelo);
  }
});

test("tamanho local usa bytes reais e quantização, separa offline de não instalado e ignora cloud", () => {
  const installed = [
    { name: "qwen3.5:4b", size: 2 * 1024 ** 3, details: { quantization_level: "Q4_K_M" } },
    { name: "qwen3.5:cloud", size: 10 },
    { name: "gemma4:12b", remote_host: "https://ollama.com", size: 1 },
  ];
  assert.match(menu.installedLabel("qwen3.5", installed, true), /2 GiB \(Q4_K_M\)/);
  assert.doesNotMatch(menu.installedLabel("qwen3.5", installed, true), /cloud/);
  assert.match(menu.installedLabel("gemma4", installed, true), /Não instalado/);
  assert.match(menu.installedLabel("qwen3.5", installed, false), /indisponível/);
  assert.equal(menu.formatBytes(undefined), "tamanho não informado");
  assert.equal(menu.familyOf("library/qwen3.5:4b"), "qwen3.5");
});

test("scripts inline e arquivo externo têm sintaxe válida", () => {
  new vm.Script(source);
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(match[1]) && !/application\/(?:ld\+)?json/.test(match[1])) new vm.Script(match[2]);
  }
  assert.ok(html.indexOf('src="/chat-integrado/ollama-model-menu.js"') < html.indexOf("const UI_ONLY"));
});

test("UI preserva operações existentes e acrescenta todas as famílias com informações pesquisáveis", () => {
  const ctx = vm.createContext({
    MestreOllamaMenu: menu,
    homeCategories: [{ id: "cat-modelos", label: "Modelos", cmds: [
      ["Instalar coder", "ollama pull qwen2.5-coder:3b-instruct", "coder"],
      ["Instalar phi4", "ollama pull phi4", "phi4"],
    ] }],
    opsById: new Map([["phi4", { description: "Assistente local Phi-4." }]]),
    normalizarRotulo: (s) => s.toLowerCase(),
  });
  vm.runInContext(fragment("function addOllamaMenuCatalog()", "async function loadHomeCatalog()"), ctx);
  vm.runInContext("addOllamaMenuCatalog()", ctx);
  const cmds = ctx.homeCategories[0].cmds;
  assert.equal(cmds.length, 180);
  assert.equal(cmds[0][2], "coder");
  assert.equal(cmds[0][1], "ollama pull qwen2.5-coder:3b-instruct");
  assert.match(cmds[1][3].entry.description, /Raciocínio/);
  assert.equal(cmds[1][3].entry.parameterLabel, "14B");
  for (const model of menu.models) assert.ok(cmds.some((cmd) => cmd[3]?.entry.name === model.name), model.name);
  Object.assign(ctx, {
    favorites: [], ollamaMenuState: { installed: [], online: true },
    isDangerous: () => false,
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]),
  });
  vm.runInContext(fragment("function renderCards(", "function renderHome()"), ctx);
  const cards = vm.runInContext("renderCards(homeCategories[0].cmds, 'cat-modelos')", ctx);
  assert.equal((cards.match(/data-ollama-family=/g) || []).length, 180);
  assert.equal((cards.match(/<strong>Função:/g) || []).length, 180);
  assert.equal((cards.match(/<strong>Variantes\/tamanhos:/g) || []).length, 180);
  assert.match(cards, /Não instalado localmente/);
  assert.match(cards, /Instalar com confirmação/);
  assert.match(cards, /Fonte e tags/);
});

test("cancelar confirmação interrompe instalação antes de acessar o DOM ou enviar comandos", async () => {
  const ctx = vm.createContext({
    serverOnline: true,
    askCommandConfirmation: async (options) => {
      assert.equal(options.okLabel, "Baixar modelo");
      assert.match(options.reason, /GB.*quantização/);
      return false;
    },
  });
  vm.runInContext(fragment("async function confirmBeforeExecution(", "// Consulta a whitelist"), ctx);
  vm.runInContext(fragment("async function executeCmd(code,", "// ====="), ctx);
  // Não há document/fetch/dispatchCommand neste contexto: qualquer acesso faria o teste falhar.
  await vm.runInContext('executeCmd("ollama pull qwen3.5:4b", { downloadModel: "qwen3.5:4b" })', ctx);
});
