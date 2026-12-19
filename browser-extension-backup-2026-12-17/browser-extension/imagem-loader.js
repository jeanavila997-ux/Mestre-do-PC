// Obtém os bytes da imagem do menu de contexto. Tudo local: nada é enviado a terceiros.
import { ehImagemAnalisavel, dimensoesAlvo } from "./imagem-core.js";

const ERRO_BLOQUEIO =
  "O site bloqueia a leitura desta imagem (CORS/protegida). Abra a imagem em uma aba própria ou salve-a e tente de novo.";

export function dataUrlParaBlob(dataUrl) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl));
  if (!m) throw new Error("data URL inválida");
  const tipo = m[1] || "application/octet-stream";
  const bruto = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = Uint8Array.from(bruto, (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: tipo });
}

// Lê a imagem dentro da aba de origem (mesma origem/cookies da página).
async function executarNaAbaPadrao(tabId, srcUrl) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [srcUrl],
    func: async (url) => {
      const paraDataUrl = (blob) =>
        new Promise((ok, falha) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.onerror = () => falha(r.error);
          r.readAsDataURL(blob);
        });
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(String(resp.status));
        return await paraDataUrl(await resp.blob());
      } catch {
        const img = [...document.images].find((i) => i.currentSrc === url || i.src === url);
        if (!img) throw new Error("imagem não encontrada na página");
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        return c.toDataURL("image/png"); // lança se a imagem estiver "tainted"
      }
    },
  });
  return result;
}

// Reduz o maior lado a 2000 px (OCR mais rápido, menos memória).
export async function redimensionarPadrao(blob) {
  const bmp = await createImageBitmap(blob);
  const { largura, altura } = dimensoesAlvo(bmp.width, bmp.height);
  if (largura === bmp.width && altura === bmp.height) {
    bmp.close?.();
    return blob;
  }
  const canvas = new OffscreenCanvas(largura, altura);
  canvas.getContext("2d").drawImage(bmp, 0, 0, largura, altura);
  bmp.close?.();
  return canvas.convertToBlob({ type: "image/png" });
}

export async function carregarImagem(srcUrl, { tabId } = {}, deps = {}) {
  const {
    fetch: buscar = globalThis.fetch?.bind(globalThis),
    executarNaAba = executarNaAbaPadrao,
    redimensionar = redimensionarPadrao,
  } = deps;

  if (!ehImagemAnalisavel(srcUrl)) throw new Error("Tipo de imagem não suportado (use PNG, JPG, WebP, GIF ou BMP).");

  let blob = null;
  if (!/^blob:/i.test(srcUrl)) {
    try {
      const resp = await buscar(srcUrl);
      if (resp.ok) {
        const b = await resp.blob();
        if (String(b.type).startsWith("image/")) blob = b;
      }
    } catch {
      // cai para a leitura pela aba
    }
  }

  if (!blob && tabId != null) {
    try {
      blob = dataUrlParaBlob(await executarNaAba(tabId, srcUrl));
    } catch {
      // erro único abaixo
    }
  }

  if (!blob) throw new Error(ERRO_BLOQUEIO);
  return redimensionar(blob);
}
