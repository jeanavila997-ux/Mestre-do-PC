// Catálogo informado pelo usuário. Parâmetros não são tamanho de download nem RAM.
// As tags e capacidades devem ser conferidas na biblioteca oficial antes de baixar.
(() => {
  const rows = `
molmoweb2|2b 4b 9b 27b|vision|Agentes de navegação que interpretam capturas de tela de sites.
nemotron-3.5-decision|8b|decision|Escolhas, probabilidades sim/não e pontuações para classificação.
molmo3|4b 8b|vision|Interpretação de múltiplas imagens, relações espaciais e cenas 3D.
embeddinggemma-biomed|740m|vision embedding audio|Vetores para busca e comparação de conteúdo biomédico.
medgemma2|e4b 26b|vision tools thinking audio|Pesquisa e assistência em fluxos clínicos; não substitui profissionais de saúde.
d3.1-nano|2b|vision decision|Classificação de texto e imagens com escolhas e pontuações.
pplx-decider-flash|4b|vision decision|Decisões rápidas, roteamento e classificação.
mimo-v2.6|9b|vision tools thinking|Programação e agentes com uso de ferramentas.
lfm3|1.7b|tools thinking|Agentes locais compactos e aplicações especializadas.
lfm3-audio|2b|vision tools audio|Compreensão e processamento de áudio em dispositivo local.
lfm3-omni|2b|vision tools audio|Compreensão de texto, imagens, vídeo e áudio; respostas em texto e voz.
lfm3-vl|2b|vision tools thinking|Compreensão visual em dispositivos locais.
d3|2b 4b 9b 27b|vision decision|Transforma texto, dados e imagens em escolhas e avaliações.
d1-omni|600m 2b|vision decision audio|Decisões multimodais e classificação compacta.
bonsai-2|2b 4b 9b 27b|vision tools thinking|Compreensão visual com pesos ternários para reduzir armazenamento.
d1|2b 3b|vision decision|Classificação e decisões sobre texto e imagens.
nemotron-3.5-bolt|e2b e4b|vision tools thinking audio|Código, raciocínio e ferramentas com modelo multimodal compacto.
embeddinggemma-2|270m 440m 570m 740m|vision embedding audio|Vetores multimodais para busca semântica e comparação.
strands-decider|2b|decision|Classificação rápida, roteamento e pontuação.
tev1|0.8b 4b|tools decision thinking|Classificação e roteamento; não é um modelo de conversa geral.
ornith-1.5|9b 35b 122b 397b|vision tools thinking|Agentes e programação com raciocínio e compreensão visual.
granite4.2|3b 8b 30b|tools thinking|Aplicações empresariais, código, RAG e saídas JSON estruturadas.
ornith|9b 35b|tools thinking|Programação com agentes e uso de ferramentas.
lfm2.5|8b 24b|tools thinking|Agentes locais e chamadas de ferramentas em hardware de consumo.
minicpm-v4.5|8b|vision|Interpretação de imagens, múltiplas imagens e vídeo.
minicpm-v4.6|1b|vision|Compreensão eficiente de imagens e vídeos em dispositivos compactos.
granite4.1-guardian|8b|tools thinking|Avalia segurança de prompts e respostas; uso como juiz, não chat geral.
granite4.1|3b 8b 30b|tools|Assistência empresarial multilíngue, código, RAG e JSON.
medgemma1.5|4b|vision|Pesquisa sobre textos e imagens médicas; exige validação profissional.
medgemma|4b 27b|vision|Compreensão de textos e imagens médicas para pesquisa.
gemma4|e2b e4b 12b 26b 31b|vision tools thinking audio|Raciocínio, código, agentes e compreensão multimodal.
qwen3.5|0.8b 2b 4b 9b 27b 35b 122b|vision tools thinking|Assistência multimodal, programação e agentes.
lfm2.5-thinking|1.2b|tools thinking|Raciocínio e ferramentas em dispositivos locais.
translategemma|4b 12b 27b|vision|Tradução entre idiomas e compreensão de conteúdo visual.
functiongemma|270m|tools|Chamadas de funções e controle de ferramentas; não chat geral.
nemotron-3-nano|4b 30b|tools thinking|Agentes, raciocínio e chamadas de ferramentas.
olmo-3|7b 32b|tools thinking|Pesquisa aberta, raciocínio e assistência com ferramentas.
rnj-1|8b|tools|Programação e problemas científicos e técnicos.
ministral-3|3b 8b 14b|vision tools|Visão e agentes em hardware local.
deepseek-ocr|3b|vision|Reconhecimento de texto em imagens e documentos.
granite4|350m 1b 3b|tools|Seguir instruções e chamar ferramentas em aplicações locais.
qwen3-embedding|0.6b 4b 8b|embedding|Vetores de texto para busca semântica, RAG e comparação.
qwen3-vl|2b 4b 8b 30b 32b 235b|vision tools thinking|Compreensão de imagens, documentos e agentes visuais.
embeddinggemma|300m|embedding|Vetores de texto para busca semântica e recuperação.
gemma3n|e2b e4b|vision|Compreensão visual eficiente em dispositivos pessoais.
qwen2.5vl|3b 7b 32b 72b|vision|Interpretação de imagens e documentos visuais.
phi4-mini-reasoning|3.8b|thinking|Raciocínio e resolução de problemas em modelo compacto.
qwen3|0.6b 1.7b 4b 8b 14b 30b 32b 235b|tools thinking|Chat multilíngue, raciocínio, código e ferramentas.
granite3.3|2b 8b|thinking|Seguir instruções e raciocinar sobre textos longos.
deepcoder|1.5b 14b||Geração, compreensão e correção de código.
cogito|3b 8b 14b 32b 70b|tools thinking|Assistência geral com raciocínio híbrido e ferramentas.
exaone-deep|2.4b 7.8b 32b|thinking|Raciocínio matemático, lógico e programação.
gemma3|270m 1b 4b 12b 27b|vision|Assistência geral; capacidades visuais variam conforme a variante.
command-r7b-arabic|7b|tools|Aplicações empresariais em árabe e uso de ferramentas.
granite3.2-vision|2b|vision tools|Leitura de tabelas, gráficos, diagramas e documentos.
phi4-mini|3.8b|tools|Assistência multilíngue, raciocínio e chamadas de funções.
granite3.2|2b 8b|tools thinking|Raciocínio e assistência com contexto longo.
deepscaler|1.5b|thinking|Raciocínio matemático em modelo compacto.
openthinker|7b 32b|thinking|Raciocínio e resolução detalhada de problemas.
deepseek-r1|1.5b 7b 8b 14b 32b 70b 671b|tools thinking|Raciocínio, matemática e programação.
olmo2|7b 13b||Pesquisa aberta e geração de texto.
command-r7b|7b|tools|RAG, chat empresarial e agentes compactos.
dolphin3|8b|tools|Assistência geral, código, matemática e ferramentas.
smallthinker|3b|thinking|Raciocínio compacto para problemas de texto.
granite3.1-dense|2b 8b|tools|Chat empresarial, instruções e ferramentas.
granite3.1-moe|1b 3b|tools|Geração de texto com mistura de especialistas e baixa latência.
falcon3|1b 3b 7b 10b||Assistência geral, ciência, matemática e código.
granite-embedding|30m 278m|embedding|Vetores de texto para busca e recuperação multilíngue.
exaone3.5|2.4b 7.8b 32b||Assistência bilíngue em inglês e coreano.
snowflake-arctic-embed2|568m|embedding|Busca semântica multilíngue com vetores de texto.
sailor2|1b 8b 20b||Assistência em idiomas do Sudeste Asiático.
marco-o1|7b|thinking|Raciocínio sobre problemas e tarefas do mundo real.
tulu3|8b 70b||Seguir instruções e assistência geral aberta.
opencoder|1.5b 8b||Programação e assistência em inglês e chinês.
llama3.2-vision|11b 90b|vision|Compreensão visual e raciocínio sobre imagens.
smollm2|135m 360m 1.7b|tools|Geração de texto e ferramentas com modelos compactos.
granite3-guardian|2b 8b|safety|Detecta riscos em prompts e respostas; não chat geral.
aya-expanse|8b 32b|tools|Assistência multilíngue e ferramentas.
granite3-dense|2b 8b|tools|RAG, geração de código e ferramentas empresariais.
granite3-moe|1b 3b|tools|Texto e ferramentas com mistura de especialistas.
shieldgemma|2b 9b 27b|safety|Classificação de segurança de entradas e respostas.
llama-guard3|1b 8b|safety|Classifica segurança de conteúdo de prompts e respostas.
llama3.2|1b 3b|tools|Chat compacto e chamadas de ferramentas.
qwen2.5-coder|0.5b 1.5b 3b 7b 14b 32b|tools|Geração, correção, explicação e conclusão de código.
nemotron-mini|4b|tools|Chat, RAG, interpretação de papéis e chamadas de funções.
qwen2.5|0.5b 1.5b 3b 7b 14b 32b 72b|tools|Assistência multilíngue, código e contexto longo.
bespoke-minicheck|7b||Verificação de fatos e consistência de afirmações com fontes.
reader-lm|0.5b 1.5b||Conversão de HTML em Markdown para extração de conteúdo.
minicpm-v|8b|vision|Compreensão de imagens e tarefas visuais.
yi-coder|1.5b 9b||Geração, compreensão e correção de código.
qwen2-math|1.5b 7b 72b||Resolução de problemas matemáticos.
hermes3|3b 8b 70b 405b|tools|Chat geral, instruções e agentes com ferramentas.
phi3.5|3.8b||Assistência e raciocínio com modelo compacto.
smollm|135m 360m 1.7b||Geração de texto compacta para dispositivos locais.
bge-large|335m|embedding|Vetores de texto para busca e similaridade.
paraphrase-multilingual|278m|embedding|Similaridade, agrupamento e busca de textos multilíngues.
bge-m3|567m|embedding|Recuperação e busca semântica multilíngue.
llama3.1|8b 70b 405b|tools|Chat, código, instruções e ferramentas.
nuextract|3.8b||Extração de informações de texto para dados estruturados.
mistral-nemo|12b|tools|Assistência geral com contexto longo e ferramentas.
llama3-groq-tool-use|8b 70b|tools|Chamadas de funções e agentes com ferramentas.
mathstral|7b||Raciocínio matemático e descoberta científica.
codegeex4|9b||Programação e conclusão de código.
glm4|9b||Assistência geral multilíngue.
internlm2|1m 1.8b 7b 20b||Assistência geral e raciocínio; confira o significado das tags na fonte.
gemma2|2b 9b 27b||Chat geral, raciocínio e geração de texto.
qwen2|0.5b 1.5b 7b 72b|tools|Assistência multilíngue e ferramentas.
granite-code|3b 8b 20b 34b||Geração e compreensão de código.
aya|8b 35b||Assistência e geração de texto multilíngue.
falcon2|11b||Geração de texto e assistência geral.
llama3-chatqa|8b 70b||Perguntas e respostas com documentos e RAG.
llava-phi3|3.8b|vision|Perguntas e respostas sobre imagens com modelo compacto.
llava-llama3|8b|vision|Compreensão e descrição de imagens.
llama3-gradient|8b 70b||Leitura e geração de texto com contexto estendido.
moondream|1.8b|vision|Descrição e análise de imagens em hardware compacto.
phi3|3.8b 14b||Assistência, raciocínio e código com modelos leves.
dolphin-llama3|8b 70b||Chat geral, instruções e programação.
llama3|8b 70b||Chat, código e geração de texto.
codeqwen|7b||Programação e compreensão de código.
snowflake-arctic-embed|22m 33m 110m 137m 335m|embedding|Vetores para busca e recuperação de texto.
wizardlm2|7b 8x22b||Chat multilíngue, raciocínio e tarefas complexas.
codegemma|2b 7b||Conclusão, geração e compreensão de código.
mxbai-embed-large|335m|embedding|Vetores de texto para busca e comparação semântica.
dolphincoder|7b 15b||Geração e assistência de programação.
starcoder2|3b 7b 15b||Geração e conclusão de código em vários idiomas de programação.
all-minilm|22m 33m|embedding|Vetores de frases para busca, similaridade e agrupamento.
gemma|2b 7b||Assistência geral e geração de texto.
stablelm2|1.6b 12b||Geração de texto multilíngue, incluindo português.
duckdb-nsql|7b||Conversão de perguntas em consultas SQL.
qwen|0.5b 1.8b 4b 7b 14b 32b 72b 110b||Assistência multilíngue e geração de texto.
tinydolphin|1.1b||Chat experimental compacto.
stable-code|3b||Conclusão e geração de código.
tinyllama|1.1b||Geração de texto e chat compacto.
notus|7b||Chat e assistência seguindo instruções.
dolphin-mistral|7b||Chat geral e programação.
nous-hermes2|10.7b 34b||Assistência, programação e discussão científica.
dolphin-phi|2.7b||Chat e assistência com modelo compacto.
phi|2.7b||Raciocínio, linguagem e programação em modelo compacto.
solar|10.7b||Chat e tarefas de instrução de uma interação.
bakllava|7b|vision|Descrição e perguntas sobre imagens.
llava|7b 13b 34b|vision|Compreensão de imagens e diálogo visual.
stablelm-zephyr|3b||Chat e instruções em modelo compacto.
magicoder|7b||Geração e compreensão de código.
deepseek-llm|7b 67b||Geração de texto e assistência bilíngue.
meditron|7b 70b||Pesquisa de linguagem médica; não substitui avaliação profissional.
starling-lm|7b||Chat e respostas seguindo instruções.
orca2|7b 13b||Raciocínio e resolução de problemas com instruções.
deepseek-coder|1.3b 6.7b 33b||Geração, conclusão e explicação de código.
neural-chat|7b||Chat e assistência multilíngue.
openchat|7b||Chat geral e instruções.
yi|6b 9b 34b||Assistência bilíngue e geração de texto.
yarn-mistral|7b||Leitura e geração de textos com contexto estendido.
yarn-llama2|7b 13b||Assistência textual com contexto estendido.
xwinlm|7b 13b||Chat e instruções.
mistrallite|7b||Processamento de textos longos e chat.
mistral-openorca|7b||Chat e instruções.
zephyr|7b 141b||Chat geral e assistência seguindo instruções.
nexusraven|13b|tools|Chamadas de funções e automação por ferramentas.
samantha-mistral|7b||Conversa sobre filosofia, psicologia e relações pessoais.
starcoder|1b 3b 7b 15b||Geração de código em vários idiomas de programação.
sqlcoder|7b 15b||Geração de consultas SQL a partir de texto.
mistral|7b|tools|Chat, código e chamadas de ferramentas.
falcon|7b 40b 180b||Resumo, geração de texto e chat.
codellama|7b 13b 34b 70b||Geração, explicação e conclusão de código.
wizardlm-uncensored|13b||Chat e geração de texto.
wizard-vicuna|13b||Chat e assistência seguindo instruções.
wizard-vicuna-uncensored|7b 13b 30b||Chat e geração de texto.
wizard-math|7b 13b 70b||Raciocínio matemático e lógico.
vicuna|7b 13b 33b||Chat geral e assistência textual.
stable-beluga|7b 13b 70b||Chat e instruções.
orca-mini|3b 7b 13b 70b||Chat geral em variantes de tamanhos diferentes.
open-orca-platypus2|13b||Chat, instruções e geração de código.
nous-hermes|7b 13b||Chat geral e instruções.
medllama2|7b||Pesquisa e perguntas sobre textos médicos.
llama2|7b 13b 70b||Chat e geração de texto.
llama2-uncensored|7b 70b||Chat e geração de texto.
llama2-chinese|7b 13b||Chat e assistência em chinês.
everythinglm|13b||Chat e leitura de textos com contexto estendido.
codeup|13b||Geração e assistência de programação.
`.trim().split("\n");
  const capabilities = {
    vision: "Visão (imagens)", tools: "Uso de ferramentas", thinking: "Raciocínio",
    audio: "Áudio", embedding: "Embeddings (vetores)", decision: "Decisão/classificação",
    safety: "Avaliação de segurança",
  };
  const models = rows.map((row) => {
    const [name, sizes, flags, description] = row.split("|");
    return Object.freeze({ name, sizes: Object.freeze(sizes.split(" ")), capabilities: Object.freeze(flags ? flags.split(" ").map((flag) => capabilities[flag]) : ["Texto"]), description });
  });
  // Modelos que já existiam no menu: acrescenta informações sem autorizar novas tags.
  const additionalModels = [
    { name: "phi4", parameterLabel: "14B", description: "Raciocínio, matemática, programação e assistência textual.", capabilities: ["Texto", "Raciocínio"] },
    { name: "deepseek-coder-v2", parameterLabel: "16B / 236B (MoE)", description: "Geração, compreensão e correção de código com mistura de especialistas.", capabilities: ["Texto", "Programação"] },
    { name: "moondream2", parameterLabel: "1,8B (confira o alias e a versão)", description: "Descrição de imagens e perguntas sobre conteúdo visual em modelo compacto.", capabilities: ["Visão (imagens)"] },
    { name: "athene-v2", parameterLabel: "72B", description: "Chat, raciocínio e programação; modelo grande para hardware com muita memória.", capabilities: ["Texto", "Raciocínio", "Programação"] },
  ].map((entry) => Object.freeze({ ...entry, sizes: Object.freeze([]), capabilities: Object.freeze(entry.capabilities) }));
  function familyOf(model) {
    return String(model || "").replace(/^library\//, "").split(":")[0];
  }
  function installedFor(name, installed) {
    return installed.filter((model) => familyOf(model.name || model.model) === name && !model.remote_host && !model.remote_model && !/(?:^|[:-])cloud(?:$|-)/i.test(model.name || model.model || ""));
  }
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "tamanho não informado";
    return (bytes / (1024 ** 3)).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " GiB";
  }
  function installedLabel(name, installed, online) {
    if (!online) return "Ollama indisponível: tamanho local não consultado.";
    const matches = installedFor(name, installed);
    if (!matches.length) return "Não instalado localmente — tamanho em disco ainda não disponível.";
    return matches.map((model) => `${model.name || model.model}: ${formatBytes(model.size)}${model.details?.quantization_level ? ` (${model.details.quantization_level})` : ""}`).join("; ");
  }
  globalThis.MestreOllamaMenu = Object.freeze({ models: Object.freeze(models), additionalModels: Object.freeze(additionalModels), familyOf, installedFor, formatBytes, installedLabel });
})();
