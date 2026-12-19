import test from "node:test";
import assert from "node:assert/strict";
import { criarOcr, caminhosTesseract } from "./ocr.js";

function fabrica() {
  const log = { criados: [], terminados: 0, reconhecidos: [] };
  const criarWorker = async (idiomas) => {
    log.criados.push(idiomas);
    return {
      recognize: async (img) => { log.reconhecidos.push(img); return { data: { text: "  Olá mundo \n" } }; },
      terminate: async () => { log.terminados++; },
    };
  };
  return { criarWorker, log };
}

test("extrairTexto devolve o texto limpo e usa por+eng por padrão", async () => {
  const { criarWorker, log } = fabrica();
  const ocr = criarOcr({ criarWorker });
  assert.equal(await ocr.extrairTexto("img"), "Olá mundo");
  assert.deepEqual(log.criados[0], ["por", "eng"]);
});

test("reaproveita o worker para o mesmo idioma e cria outro para idioma diferente", async () => {
  const { criarWorker, log } = fabrica();
  const ocr = criarOcr({ criarWorker });
  await ocr.extrairTexto("a");
  await ocr.extrairTexto("b");
  assert.equal(log.criados.length, 1);
  await ocr.extrairTexto("c", { idiomas: ["eng"] });
  assert.equal(log.criados.length, 2);
});

test("encerrar termina todos os workers e permite recriar", async () => {
  const { criarWorker, log } = fabrica();
  const ocr = criarOcr({ criarWorker });
  await ocr.extrairTexto("a");
  await ocr.extrairTexto("a", { idiomas: ["eng"] });
  await ocr.encerrar();
  assert.equal(log.terminados, 2);
  await ocr.extrairTexto("a");
  assert.equal(log.criados.length, 3);
});

test("falha ao criar worker vira erro claro e não deixa cache quebrado", async () => {
  let n = 0;
  const ocr = criarOcr({ criarWorker: async () => { if (n++ === 0) throw new Error("wasm"); return { recognize: async () => ({ data: { text: "ok" } }), terminate: async () => {} }; } });
  await assert.rejects(() => ocr.extrairTexto("a"), /OCR/);
  assert.equal(await ocr.extrairTexto("a"), "ok");
});

test("caminhosTesseract aponta só para arquivos locais da extensão", () => {
  const c = caminhosTesseract((p) => `chrome-extension://abc/${p}`);
  for (const v of Object.values(c)) assert.match(v, /^chrome-extension:\/\/abc\/vendor\/tesseract\//);
  assert.ok(!JSON.stringify(c).includes("http"));
});
