// Página de resultado das ações de imagem (menu de contexto). Tudo roda local.
import { executarAcaoImagem } from "./imagem-core.js";
import { carregarImagem } from "./imagem-loader.js";
import { ocr } from "./ocr.js";
import { salvarMemoria } from "./memory-db.js";
import { chatWithAI, launcherOnline } from "./mestre-api.js";

const $ = (id) => document.getElementById(id);
const TITULOS = {
  ocr: "Extrair texto",
  traduzir: "Traduzir para português",
  memoria: "Salvar na memória",
  chat: "Conversar com a imagem",
};

function mostrar(id, texto) {
  const el = $(id);
  el.textContent = texto;
  el.hidden = false;
}

// Texto vai ao chat por storage.session (o chat.js consome "pendingPrompt").
async function abrirChat({ texto }) {
  await chrome.storage.session.set({ pendingPrompt: String(texto).slice(0, 4000) });
  await chrome.tabs.create({ url: chrome.runtime.getURL("chat.html") });
}

async function lerPedido() {
  const id = new URLSearchParams(location.search).get("id");
  if (!id) throw new Error("Pedido de imagem ausente. Use o menu de contexto sobre uma imagem.");
  const chave = `pendingImagem:${id}`;
  const dados = (await chrome.storage.session.get(chave))[chave];
  await chrome.storage.session.remove(chave);
  if (!dados?.src) throw new Error("Pedido de imagem expirado. Tente de novo pelo menu de contexto.");
  return dados;
}

async function principal() {
  $("fechar").addEventListener("click", () => window.close());
  try {
    const pedido = await lerPedido();
    $("titulo").textContent = TITULOS[pedido.acao] || "Imagem";
    $("status").textContent = "Lendo a imagem (processamento local)…";
    const resultado = await executarAcaoImagem(
      pedido.acao,
      { srcUrl: pedido.src, pageUrl: pedido.pageUrl, tabId: pedido.tabId },
      {
        carregarImagem,
        ocr: (imagem) => ocr.extrairTexto(imagem),
        // Traduz só pelo launcher local: id inexistente força o caminho Ollama,
        // nunca um provedor externo (o texto da imagem pode ser privado).
        traduzir: (prompt) => chatWithAI([{ role: "user", content: prompt }], { providerId: "__somente-local__" }),
        salvarMemoria,
        abrirChat,
        launcherOnline,
        modeloVisao: async () => null, // Fase 1: sem modelo de visão; chat usa o texto do OCR
      },
    );
    $("status").textContent = resultado.ok ? "Pronto." : "Não foi possível concluir.";
    if (resultado.aviso) mostrar("aviso", resultado.aviso);
    if (resultado.erro) mostrar("erro", resultado.erro);
    if (resultado.texto) {
      mostrar("resultado", resultado.texto);
      $("copiar").hidden = false;
      $("copiar").addEventListener("click", async () => {
        await navigator.clipboard.writeText(resultado.texto);
        $("copiar").textContent = "Copiado";
      });
    }
  } catch (e) {
    $("status").textContent = "Não foi possível concluir.";
    mostrar("erro", e?.message || String(e));
  } finally {
    await ocr.encerrar().catch(() => {});
  }
}

principal();
