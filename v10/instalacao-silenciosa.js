// Instalações do catálogo (winget install) rodam sem janela de instalador.
//
// O job já roda o PowerShell com windowsHide, mas o winget abre o instalador
// gráfico de muitos pacotes. Estas flags pedem instalação silenciosa e proíbem
// prompts interativos. Só mexe em trechos "winget install" e não toca em outros
// comandos. O comando já passou pela whitelist; aqui só acrescentamos flags fixas.

const FLAGS_SILENCIOSAS = "--silent --disable-interactivity";

/**
 * Acrescenta as flags de instalação silenciosa a cada "winget install" do comando.
 * Trechos que já trazem --silent ou --disable-interactivity ficam como estão.
 */
export function silenciarInstalacao(cmd) {
  const texto = String(cmd ?? "");
  return texto.replace(/\bwinget install\b([^;\n]*)/g, (trecho, resto) => {
    if (/--silent\b|--disable-interactivity\b/.test(resto)) return trecho;
    return `winget install ${FLAGS_SILENCIOSAS}${resto}`;
  });
}
