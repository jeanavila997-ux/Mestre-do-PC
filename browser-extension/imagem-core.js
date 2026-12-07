// Lógica pura das ações do menu de imagem (sem DOM nem chrome.*): testável em Node.
import { limparTexto, LIMITE_MEMORIA_TEXTO } from "./chat-core.js";

export const ACOES_IMAGEM = ["ocr", "traduzir", "memoria", "chat"];
const LADO_MAXIMO = 2000;
const AVISO_SEM_TEXTO = "Nenhum texto encontrado";
const AVISO_SEM_VISAO =
  "Nenhum modelo de visão instalado: enviei só o texto extraído. Para conversar com a imagem em si, instale o moondream2 no Ollama.";

export function ehImagemAnalisavel(srcUrl) {
  if (typeof srcUrl !== "string" || !srcUrl) return false;
  if (/^data:image\/svg/i.test(srcUrl)) return false;
  if (/^data:image\//i.test(srcUrl) || /^blob:/i.test(srcUrl)) return true;
  if (!/^https?:\/\//i.test(srcUrl)) return false;
  try {
    return !/\.svg$/i.test(new URL(srcUrl).pathname);
  } catch {
    return false;
  }
}

export function dimensoesAlvo(largura, altura, maxLado = LADO_MAXIMO) {
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || largura <= 0 || altura <= 0) {
    throw new Error("Dimensões inválidas");
  }
  const maior = Math.max(largura, altura);
  if (maior <= maxLado) return { largura, altura };
  const fator = maxLado / maior;
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}

export function montarPromptTraducao(texto, idioma = "português") {
  return `Traduza o texto abaixo para ${idioma}. Responda apenas com a tradução.\n\n${limparTexto(texto)}`;
}

export function montarMemoriaImagem({ texto, srcUrl = "", pageUrl = "" } = {}) {
  const limpo = String(texto ?? "").trim().slice(0, LIMITE_MEMORIA_TEXTO);
  if (!limpo) return null;
  const origem = `Imagem ${srcUrl}${pageUrl ? ` (página ${pageUrl})` : ""}`.slice(0, 300);
  return { texto: limpo, origem };
}

export async function executarAcaoImagem(acao, ctx, deps) {
  if (!ACOES_IMAGEM.includes(acao)) return { ok: false, erro: `Ação desconhecida: ${acao}` };
  try {
    const imagem = await deps.carregarImagem(ctx.srcUrl, { tabId: ctx.tabId });

    if (acao === "chat") {
      const modelo = await deps.modeloVisao();
      if (modelo) {
        await deps.abrirChat({ texto: "Descreva esta imagem.", imagem, modelo });
        return { ok: true };
      }
      const texto = String((await deps.ocr(imagem)) ?? "").trim();
      if (!texto) return { ok: false, erro: `Não encontrei texto na imagem e não há modelo de visão. ${AVISO_SEM_VISAO}` };
      await deps.abrirChat({ texto: `Texto extraído de uma imagem:\n\n${limparTexto(texto)}` });
      return { ok: true, aviso: AVISO_SEM_VISAO };
    }

    const texto = String((await deps.ocr(imagem)) ?? "").trim();
    if (!texto) return { ok: true, aviso: AVISO_SEM_TEXTO };

    if (acao === "ocr") return { ok: true, texto };

    if (acao === "memoria") {
      await deps.salvarMemoria(montarMemoriaImagem({ texto, srcUrl: ctx.srcUrl, pageUrl: ctx.pageUrl }));
      return { ok: true, texto };
    }

    // traduzir
    if (!(await deps.launcherOnline())) {
      return { ok: false, erro: "O launcher do Mestre está offline: não consegui traduzir. O texto extraído foi mantido.", texto };
    }
    const traducao = await deps.traduzir(montarPromptTraducao(texto));
    return { ok: true, texto: String(traducao).trim() };
  } catch (e) {
    return { ok: false, erro: e?.message || String(e) };
  }
}

// ---- Menu de contexto (contexts: ["image"]) ----
export const ITENS_MENU_IMAGEM = [
  { id: "mestre-img-ocr", acao: "ocr", title: "📝 Extrair texto" },
  { id: "mestre-img-traduzir", acao: "traduzir", title: "🌐 Traduzir para: português" },
  { id: "mestre-img-memoria", acao: "memoria", title: "🧠 Salvar na memória" },
  { id: "mestre-img-chat", acao: "chat", title: "💬 Conversar com a imagem" },
];

export function acaoDoMenuImagem(menuId) {
  return ITENS_MENU_IMAGEM.find((i) => i.id === menuId)?.acao ?? null;
}

// Pedido entregue à página imagem.html (via storage.session). null = não suportado.
export function montarPedidoImagem(acao, info, tab) {
  if (!ACOES_IMAGEM.includes(acao) || !ehImagemAnalisavel(info?.srcUrl)) return null;
  return { acao, src: info.srcUrl, pageUrl: info.pageUrl || "", tabId: tab?.id ?? null };
}
