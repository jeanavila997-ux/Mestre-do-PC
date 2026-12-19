// OCR 100% local (tesseract.js vendorizado). A imagem nunca sai da máquina.
// Roda em página da extensão (imagem.html): service worker não cria Worker.
const IDIOMAS_PADRAO = ["por", "eng"];

// Caminhos locais dentro da extensão: nenhum URL remoto (sem CDN).
export function caminhosTesseract(getURL) {
  return {
    workerPath: getURL("vendor/tesseract/worker.min.js"),
    corePath: getURL("vendor/tesseract/core/"),
    langPath: getURL("vendor/tesseract/lang/"),
  };
}

export function criarOcr({ criarWorker }) {
  const workers = new Map(); // "por+eng" -> Promise<worker>

  async function obter(idiomas) {
    const chave = idiomas.join("+");
    if (!workers.has(chave)) {
      const p = Promise.resolve()
        .then(() => criarWorker(idiomas))
        .catch((e) => {
          workers.delete(chave);
          throw new Error(`Falha ao iniciar o OCR: ${e?.message || e}`);
        });
      workers.set(chave, p);
    }
    return workers.get(chave);
  }

  return {
    async extrairTexto(imagem, { idiomas = IDIOMAS_PADRAO } = {}) {
      const worker = await obter(idiomas);
      const { data } = await worker.recognize(imagem);
      return String(data?.text ?? "").trim();
    },
    async encerrar() {
      const todos = [...workers.values()];
      workers.clear();
      await Promise.all(todos.map((p) => p.then((w) => w.terminate()).catch(() => {})));
    },
  };
}

// Instância real, usada pelas páginas da extensão. `Tesseract` global vem de
// vendor/tesseract/tesseract.min.js, carregado por <script> em imagem.html.
export const ocr = criarOcr({
  criarWorker: (idiomas) =>
    globalThis.Tesseract.createWorker(idiomas, 1, {
      ...caminhosTesseract((p) => chrome.runtime.getURL(p)),
      workerBlobURL: false,
    }),
});
