// chat-actions.js — menu de ações por resposta da IA no Chat Integrado.
// Copiar · Reproduzir (texto todo ou trecho selecionado) · Memorizar · Responder
// (citar) · Favoritar (local) · Baixar .md · Baixar e enviar · Salvar no Obsidian.
import { authorizeKokoroOnce, speakReply, describeKokoroError, getKokoroAvailability } from "./voice-output.js";

export const CHAT_FAVORITES_KEY = "mestre.chatFavorites:v1";

export function buildMarkdown({ text, title = "Resposta do Mestre do PC", when = new Date() } = {}) {
  const corpo = String(text || "").trim();
  const data = when instanceof Date ? when : new Date(when);
  const iso = Number.isNaN(data.getTime()) ? "" : data.toISOString();
  return `# ${title}\n\n${corpo}\n\n---\n_Salvo do chat em ${iso}_\n`;
}

export function markdownFilename(when = new Date()) {
  const d = when instanceof Date ? when : new Date(when);
  const p = (n) => String(n).padStart(2, "0");
  return `resposta-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`;
}

export function selectionTextIn(container, selection) {
  if (!container || !selection) return "";
  let node = null;
  try { node = selection.anchorNode || null; } catch { return ""; }
  if (!node || (typeof container.contains === "function" && !container.contains(node))) return "";
  return String(selection.toString() || "").trim();
}

export function loadChatFavorites(storage) {
  try {
    const store = storage || globalThis.localStorage;
    const raw = store ? store.getItem(CHAT_FAVORITES_KEY) : null;
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr.filter((t) => typeof t === "string") : [];
  } catch { return []; }
}

export function isChatFavorite(text, storage) {
  return loadChatFavorites(storage).includes(String(text || ""));
}

export function toggleChatFavorite(text, storage) {
  const store = storage || globalThis.localStorage;
  const valor = String(text || "");
  const list = loadChatFavorites(store);
  const idx = list.indexOf(valor);
  let fav;
  if (idx >= 0) { list.splice(idx, 1); fav = false; }
  else { list.unshift(valor); fav = true; }
  try { if (store) store.setItem(CHAT_FAVORITES_KEY, JSON.stringify(list.slice(0, 100))); } catch { /* sem persistência */ }
  return fav;
}

function botao(bar, label, title, handler) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sync-badge msg-action-btn";
  b.textContent = label;
  b.title = title;
  b.addEventListener("click", handler);
  bar.appendChild(b);
  return b;
}

export function attachMessageActions(container, text, options = {}) {
  if (!container || !String(text || "").trim()) return null;
  const existente = container.querySelector(".msg-actions");
  if (existente) return existente;
  const fullText = String(text);
  const notify = typeof options.notify === "function"
    ? options.notify
    : (typeof globalThis.showToast === "function" ? globalThis.showToast : (m) => console.error(m));
  const fetchImpl = options.fetchImpl || fetch;
  const storage = options.storage || globalThis.localStorage;

  const bar = document.createElement("div");
  bar.className = "msg-actions";
  bar.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-top:8px";

  botao(bar, "📋 Copiar", "Copiar resposta", async () => {
    try {
      const clipboard = options.clipboard || globalThis.navigator?.clipboard;
      if (!clipboard?.writeText) throw new Error("Clipboard indisponível neste navegador.");
      await clipboard.writeText(fullText);
      notify("📋 Resposta copiada");
    } catch (e) { notify("Não foi possível copiar: " + e.message); }
  });

  const playBtn = botao(bar, "🔊 Reproduzir", "Reproduzir a resposta (ou só o trecho selecionado com o mouse)", async () => {
    if (playBtn.disabled) return;
    const selObj = typeof options.getSelection === "function"
      ? options.getSelection()
      : (typeof window !== "undefined" && window.getSelection ? window.getSelection() : null);
    const trecho = selectionTextIn(container, selObj);
    const alvo = trecho || fullText;
    const offline = getKokoroAvailability()?.available === false;
    const aprovado = offline || await authorizeKokoroOnce({ storage, confirm: options.confirm });
    if (!aprovado) { notify("Reprodução cancelada."); return; }
    playBtn.disabled = true;
    const original = playBtn.textContent;
    playBtn.textContent = "⏳";
    const limpar = () => {
      playBtn.disabled = false;
      playBtn.textContent = original;
    };
    try {
      const resultado = await speakReply(alvo, { ...(options.playbackOptions || {}), storage });
      if (resultado.mode === "browser") {
        playBtn.textContent = trecho ? "▶️ Trecho (voz do navegador)" : "▶️ Voz do navegador";
        notify(`Kokoro indisponível (${describeKokoroError(resultado.error)}) — reproduzi com a voz do navegador.`);
        resultado.voice.utterance.addEventListener?.("end", limpar, { once: true });
        return;
      }
      playBtn.textContent = trecho ? "▶️ Trecho tocando" : "▶️ Tocando";
      resultado.playback.audio.addEventListener("ended", () => {
        resultado.playback.revoke();
        limpar();
      }, { once: true });
    } catch (e) {
      limpar();
      notify("Kokoro indisponível: " + describeKokoroError(e));
    }
  });

  botao(bar, "🧠 Memorizar", "Salvar como memória do chat", async () => {
    try {
      const res = await fetchImpl("/api/memorias", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Mestre-Client": "v10-web" },
        body: JSON.stringify({ titulo: "Resposta do chat", conteudo: fullText, ativa: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || ("HTTP " + res.status));
      notify("🧠 Resposta memorizada");
    } catch (e) { notify("Não foi possível memorizar: " + e.message); }
  });

  botao(bar, "↩️ Responder", "Citar esta resposta no campo de mensagem", () => {
    const quote = fullText.split("\n").map((l) => "> " + l).join("\n").slice(0, 4000);
    const input = options.inputEl || document.getElementById("promptInput");
    if (input) { input.value = quote + "\n\n"; input.focus(); }
    notify("↩️ Citação inserida no campo de mensagem");
  });

  const favBtn = botao(
    bar,
    isChatFavorite(fullText, storage) ? "⭐ Favoritada" : "☆ Favoritar",
    "Favoritar esta resposta (local)",
    () => {
      const fav = toggleChatFavorite(fullText, storage);
      favBtn.textContent = fav ? "⭐ Favoritada" : "☆ Favoritar";
      notify(fav ? "⭐ Resposta favoritada" : "Favorito removido");
    },
  );

  const baixarMd = () => {
    const md = buildMarkdown({ text: fullText });
    const fname = markdownFilename();
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = (options.createObjectURL || URL.createObjectURL.bind(URL))(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    const rev = options.revokeObjectURL || URL.revokeObjectURL.bind(URL);
    setTimeout(() => rev(url), 1000);
    return { blob, fname, md };
  };

  botao(bar, "📥 .md", "Baixar resposta em Markdown (.md)", () => {
    baixarMd();
    notify("📥 Download do .md iniciado");
  });

  botao(bar, "📤 Enviar", "Baixar .md e compartilhar", async () => {
    const { blob, fname } = baixarMd();
    const share = options.share || (typeof navigator !== "undefined" && typeof navigator.share === "function" ? navigator.share.bind(navigator) : null);
    const canShare = options.canShare || (typeof navigator !== "undefined" && typeof navigator.canShare === "function" ? navigator.canShare.bind(navigator) : null);
    try {
      const file = typeof File !== "undefined" ? new File([blob], fname, { type: "text/markdown" }) : null;
      if (share && file && (!canShare || canShare({ files: [file] }))) {
        await share({ files: [file], title: "Resposta do Mestre do PC", text: "Resposta exportada do chat" });
        notify("📤 Arquivo compartilhado");
      } else {
        notify("📥 .md baixado — anexe manualmente para enviar");
      }
    } catch (e) {
      if (e?.name !== "AbortError") notify("Não foi possível compartilhar: " + e.message);
    }
  });

  botao(bar, "📓 Obsidian", "Salvar no Obsidian (pasta Mestre do PC/respostas)", async () => {
    try {
      const res = await fetchImpl("/api/obsidian/save", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Mestre-Client": "v10-web" },
        body: JSON.stringify({ text: fullText }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || ("HTTP " + res.status));
      notify("📓 Salvo no Obsidian: " + (d.file || "ok"));
    } catch (e) { notify("Não foi possível salvar no Obsidian: " + e.message); }
  });

  container.appendChild(bar);
  return bar;
}
