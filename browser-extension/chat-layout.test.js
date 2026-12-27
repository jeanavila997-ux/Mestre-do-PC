/**
 * UI real em navegador isolado, com chrome.storage e IA simulados.
 * Não usa perfil, credenciais, extensão instalada nem launcher de produção.
 * CHROME_PATH escolhe Chrome/Edge; CHAT_SCREENSHOT_DIR salva evidências opcionais.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { puppeteer } from "../mcp-server/node_modules/chrome-devtools-mcp/out/Default/gen/src/third_party/browser.js";

const origin = "http://127.0.0.1:17891";
const executablePath = process.env.CHROME_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

test("chat: layout responsivo, rolagem, configurações e envio sem serviços reais", { timeout: 60000 }, async () => {
  const browser = await puppeteer.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    const enviados = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => { void dialog.accept(); });
    // Intercepta TODAS as requisições: nenhuma alcança a rede/launcher real.
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin === origin && url.pathname === "/ollama/chat") {
        enviados.push(JSON.parse(request.postData()));
        void request.respond({
          status: 200, contentType: "application/x-ndjson",
          body: JSON.stringify({ message: { content: "Resposta simulada para o teste de layout." }, done: true }) + "\n",
        });
        return;
      }
      if (url.origin === origin && /^\/(?:[\w-]+\.(?:html|js)|icons\/icon32\.png)$/.test(url.pathname)) {
        const file = new URL("." + url.pathname, import.meta.url);
        if (existsSync(file)) {
          const type = url.pathname.endsWith(".js") ? "text/javascript" : url.pathname.endsWith(".png") ? "image/png" : "text/html";
          void request.respond({ status: 200, contentType: type, body: readFileSync(file) });
          return;
        }
      }
      void request.respond({ status: 404, body: "Recurso não simulado" });
    });
    await page.evaluateOnNewDocument((base) => {
      const dados = {
        extensionToken: "fixture-token", virustotalApiKey: "fixture-key",
        launcherUrl: base, chatModelOllama: "qwen2.5-coder:3b-instruct",
        llmProviders: [{ id: "fixture", nome: "Provedor de teste", model: "modelo-teste", tipo: "openai" }],
        chatMessages: Array.from({ length: 20 }, (_, i) => ({
          role: i % 2 ? "assistant" : "user",
          content: i % 2
            ? "Posso ajudar a explorar esta página. O contexto fica separado da conversa.\n\n```js\nconst exemplo = '" + "x".repeat(180) + "';\n```"
            : "Como posso usar as habilidades nesta página?",
        })),
      };
      const storage = (values) => ({
        async get(keys) {
          if (keys == null) return { ...values };
          return Object.fromEntries((Array.isArray(keys) ? keys : [keys])
            .filter((key) => key in values).map((key) => [key, values[key]]));
        },
        async set(extra) { Object.assign(values, extra); },
        async remove(keys) { for (const key of [keys].flat()) delete values[key]; },
      });
      Object.assign(window.chrome, {
        storage: { local: storage(dados), sync: storage({}), session: storage({}) },
        tabs: {
          async query() { return [{ id: 1, url: "https://github.com/jeanavila997-ux/Mestre-do-PC" }]; },
          onActivated: { addListener() {} }, onUpdated: { addListener() {} },
        },
        runtime: { openOptionsPage() {} },
      });
    }, origin);

    for (const [width, height] of [[1280, 900], [480, 820], [390, 844], [320, 640], [390, 480]]) {
      await page.setViewport({ width, height });
      await page.goto(origin + "/chat.html");
      await page.waitForFunction(() => document.querySelectorAll(".msg").length === 20
        && document.querySelector("#alvoPagina").textContent.includes("github.com"));
      const layout = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
        const main = document.querySelector("main");
        return {
          overflowX: document.documentElement.scrollWidth > innerWidth,
          overflowY: document.documentElement.scrollHeight > innerHeight,
          entrada: rect("#entrada"), composer: rect(".entrada-linha"),
          footer: rect("footer"), main: rect("main"),
          rola: main.scrollHeight > main.clientHeight,
          configFechada: !document.querySelector("details").open,
        };
      });
      assert.equal(layout.overflowX, false, `overflow horizontal em ${width}x${height}`);
      assert.equal(layout.overflowY, false, `a página inteira não deve rolar em ${width}x${height}`);
      assert.ok(layout.entrada.width >= layout.composer.width - 3, "campo ocupa toda a largura do compositor");
      assert.ok(layout.footer.bottom <= height + 1, "compositor visível sem rolar a página");
      assert.ok(layout.main.height >= 90, "conversa tem espaço mesmo em janela baixa");
      assert.ok(layout.rola && layout.configFechada, "apenas conversa rola, configurações começam recolhidas");
      if (process.env.CHAT_SCREENSHOT_DIR) {
        mkdirSync(process.env.CHAT_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: join(process.env.CHAT_SCREENSHOT_DIR, `chat-${width}x${height}.png`) });
      }
    }

    await page.setViewport({ width: 390, height: 844 });
    await page.click("summary");
    assert.equal(await page.$eval("#modeloWrap", (el) => getComputedStyle(el).display !== "none"), true);
    await page.select("#provedor", "fixture");
    assert.equal(await page.$eval("#modeloWrap", (el) => getComputedStyle(el).display), "none");
    assert.match(await page.$eval("#resumoModelo", (el) => el.textContent), /Provedor de teste/);
    await page.select("#provedor", "");
    await page.click("summary");
    await page.click("#btnPainel");
    assert.equal(await page.$eval("#btnPainel", (el) => el.getAttribute("aria-expanded")), "true");
    assert.equal(await page.$eval("#painel", (el) => el.hidden), false);
    await page.click("#btnFecharPainel");
    assert.equal(await page.$eval("#btnPainel", (el) => el.getAttribute("aria-expanded")), "false");
    assert.equal(await page.evaluate(() => document.activeElement.id), "btnPainel");

    await page.type("#entrada", "Primeira linha");
    await page.keyboard.down("Shift");
    await page.keyboard.press("Enter");
    await page.keyboard.up("Shift");
    await page.keyboard.type("Segunda linha");
    assert.equal(await page.$eval("#entrada", (el) => el.value), "Primeira linha\nSegunda linha");
    assert.equal(await page.$eval("#contador", (el) => el.textContent), "28/8000");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".msg:last-child .corpo")?.textContent.includes("Resposta simulada")
      && document.querySelector("#btnEnviar").textContent === "Enviar");
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].messages.at(-1).content, "Primeira linha\nSegunda linha");
    assert.equal(enviados[0].stream, true);
    await page.click("#btnLimpar");
    await page.waitForSelector(".vazio strong");
    if (process.env.CHAT_SCREENSHOT_DIR) {
      await page.screenshot({ path: join(process.env.CHAT_SCREENSHOT_DIR, "chat-vazio-390.png") });
    }
    assert.deepEqual(errors, [], "sem erros JavaScript");
  } finally {
    await browser.close();
  }
});
