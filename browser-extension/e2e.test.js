import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { THEMES } from "./tools-core.js";
import { puppeteer } from "../mcp-server/node_modules/chrome-devtools-mcp/out/Default/gen/src/third_party/browser.js";

test("Chrome: migracao, consentimento, opcoes e comando simulado", { timeout: 45000 }, async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    enableExtensions: [fileURLToPath(new URL(".", import.meta.url))],
  });
  try {
    const worker = await browser.waitForTarget(target => target.type() === "service_worker" && target.url().startsWith("chrome-extension://"));
    const base = worker.url().slice(0, worker.url().lastIndexOf("/"));
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/options.html");
    await page.evaluate(() => chrome.storage.sync.set({ extensionToken: "e2e-token" }));
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#extensionToken").value === "e2e-token", { polling: 250 });
    assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get("extensionToken")), {});
    assert.equal(await page.$eval("#extensionToken", input => input.type), "password");
    assert.equal(await page.$eval("#allowPageAnalysis", input => input.checked), false);
    await page.$eval("#launcherUrl", input => { input.value = "https://example.com"; });
    await page.click("#save");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("127.0.0.1"), { polling: 250 });
    assert.equal(await page.evaluate(() => document.activeElement.id), "status");
    await page.$eval("#launcherUrl", input => { input.value = "http://127.0.0.1:7777"; });
    await page.click("#save");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("salvas"), { polling: 250 });

    const requests = [];
    await page.setRequestInterception(true);
    page.on("request", request => {
      if (!request.url().startsWith("http://127.0.0.1:")) { void request.continue(); return; }
      requests.push({ url: request.url(), data: request.postData(), token: request.headers()["x-mestre-extension-token"] });
      // /run-status precisa de state+output: o popup espera o job terminar
      // e mostra a saída real (não só o jobId).
      const body = request.url().endsWith("/run")
        ? { accepted: true, jobId: "simulated-job" }
        : request.url().includes("/run-status")
          ? { state: "completed", success: true, output: "saida simulada do job simulated-job" }
          : request.url().endsWith("/ollama/chat")
            ? { message: { content: "revisao simulada do Mestre GitHub" } }
            : { version: "test", models: [] };
      void request.respond({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto(base + "/popup.html");
    await page.click("#btnEnviarPagina");
    await page.waitForFunction(() => document.querySelector("#message").textContent.includes("Autorize"), { polling: 250 });
    assert.equal(requests.some(request => request.url.endsWith("/ollama/chat")), false);
    await page.click("#btnDiagnostico");
    await page.waitForFunction(() => document.querySelector("#message").textContent.includes("simulated-job"), { polling: 250 });
    const run = requests.find(request => request.url.endsWith("/run"));
    assert.equal(run.token, "e2e-token");
    assert.equal(JSON.parse(run.data).id, "diagnostico_completo");
    assert.ok(await page.$("#secFerramentas") && await page.$("#secAdmin"));
    assert.ok((await page.$$("#adminButtons button[data-op]")).length >= 20);

    await page.$eval("#btnRevisarGithub", (button) => button.click());
    await page.waitForFunction(() => document.querySelector("#message").textContent.includes("Autorize"), { polling: 250 });
    assert.equal(requests.some((request) => request.url.endsWith("/ollama/chat")), false);
    await page.evaluate(async () => {
      await chrome.storage.local.set({ allowPageAnalysis: true });
      Object.defineProperty(chrome.scripting, "executeScript", {
        configurable: true,
        value: async () => [{ result: {
          title: "E2E review fixture",
          url: "https://github.com/owner/repo/pull/1",
          selection: "// Mestre do PC V10\nfunction sum(a, b) { return a + b; }",
        } }],
      });
      document.querySelector("#message").textContent = "";
    });
    await page.$eval("#btnRevisarGithub", (button) => button.click());
    await page.waitForFunction(() => document.querySelector("#message").textContent.trim().length > 0, { polling: 250 });
    const reviewMessage = await page.$eval("#message", (message) => message.textContent);
    assert.match(reviewMessage, /revisao simulada/, `revisão inesperada: ${reviewMessage}`);
    const review = requests.find((request) => request.url.endsWith("/ollama/chat"));
    assert.ok(review);
    assert.equal(review.token, "e2e-token");
    const reviewBody = JSON.parse(review.data);
    assert.equal(reviewBody.model, "jeanavila997/mestre-github-coder");
    assert.equal(reviewBody.options.num_ctx, 8192);
    assert.equal(reviewBody.options.num_predict, 1536);
    assert.equal(reviewBody.messages[0].role, "user");
    assert.match(reviewBody.messages[0].content, /Mestre do PC V10/);

    // Painel: reiniciar o PC só libera o botão com caixa marcada + palavra exata.
    await page.goto(base + "/tools.html?view=admin&op=admin_reiniciar_pc");
    await page.waitForFunction(() => !document.querySelector("#adminDetail").hidden, { polling: 250 });
    assert.equal(await page.$eval("#btnAdminRun", (b) => b.disabled), true);
    await page.click("#adminConfirm");
    assert.equal(await page.$eval("#btnAdminRun", (b) => b.disabled), true);
    await page.type("#adminTyped", "reiniciar");
    assert.equal(await page.$eval("#btnAdminRun", (b) => b.disabled), false);
    assert.equal(requests.filter((r) => r.url.endsWith("/run")).length, 1, "nada pode rodar sem clicar em Executar");
    await page.click('nav button[data-view="design"]');
    assert.equal(await page.$$eval("#designTheme option", (o) => o.length), Object.keys(THEMES).length);
    assert.equal(await page.$('nav button[data-view="devtools"]'), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
