/**
 * Downloads da extensão com a pasta memorizada ("downloadFolder" nas opções).
 * A extensão não pode gravar em caminho absoluto arbitrário: a configuração é
 * uma SUBPASTA de Downloads (ex.: "mestre-do-pc" → Downloads/mestre-do-pc).
 * Vazio = pasta padrão do navegador.
 */

/** Nome de arquivo seguro: troca separadores e caracteres proibidos. */
export function sanitizarNome(nome) {
  return String(nome || "arquivo")
    .replace(/[\r\n\t]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150) || "arquivo";
}

/** Caminho relativo "pasta/subpasta/arquivo.ext", cada parte sanitizada. */
export function caminhoComPasta(pasta, nome) {
  const dir = String(pasta || "").trim()
    .replace(/^\/+|\/+$/g, "")
    .split(/[/\\]+/)
    .map((parte) => sanitizarNome(parte).replace(/\.+$/, ""))
    .filter((parte) => parte && !/^(\.|\.\.)$/.test(parte))
    .join("/");
  return dir ? `${dir}/${sanitizarNome(nome)}` : sanitizarNome(nome);
}

/**
 * Baixa o conteúdo respeitando a pasta memorizada. Devolve o caminho usado.
 * Com a API chrome.downloads (permissão "downloads" no manifest) grava na
 * subpasta; sem a API (ex.: Firefox antigo), cai para o download padrão.
 */
export async function baixarComPasta(nome, conteudo, mime = "text/plain;charset=utf-8") {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([String(conteudo ?? "")], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    let pasta = "";
    try {
      const { getSettings } = await import("./settings.js");
      pasta = String((await getSettings()).downloadFolder || "").trim();
    } catch { /* sem settings: usa a pasta padrão */ }
    let caminho;
    try {
      if (!chrome.downloads?.download) throw new Error("sem API de downloads");
      caminho = caminhoComPasta(pasta, nome);
      const id = await chrome.downloads.download({ url, filename: caminho, saveAs: false, conflictAction: "uniquify" });
      if (typeof id !== "number") throw new Error("download não iniciado");
    } catch {
      // Fallback: comportamento padrão do navegador (pasta de Downloads).
      caminho = sanitizarNome(nome);
      const a = document.createElement("a");
      a.href = url;
      a.download = caminho;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    return caminho;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
}
