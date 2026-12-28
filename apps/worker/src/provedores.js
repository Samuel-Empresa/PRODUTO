// Provedores de IA (OpenAI-compatíveis) com fallback OpenRouter -> Groq ->
// Kafox, e proxy da busca vetorial do Upstash.
//
// As chaves vivem SÓ em env/secrets do Worker (wrangler secret put ...).
// Nunca são devolvidas em respostas, nunca vão para logs, nunca aparecem em
// mensagens de erro. Nos logs entra apenas provedor + estado HTTP.

const TIMEOUT_PADRAO_MS = 12_000;

/**
 * Lista ordenada de provedores configurados. Um provedor sem chave (ou, no
 * Kafox, sem modelo definido) é saltado — não é erro.
 * Modelos gratuitos por defeito, todos substituíveis por env:
 *   OPENROUTER_MODEL, GROQ_MODEL, KAFOX_MODEL (+ KAFOX_BASE_URL).
 */
export function provedoresConfigurados(env = {}) {
  const lista = [
    {
      nome: "openrouter",
      chave: env.OPENROUTER_API_KEY,
      url: "https://openrouter.ai/api/v1/chat/completions",
      modelo: env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-lightning:free",
      cabecalhosExtra: {
        // Identificação pedida pelo OpenRouter; sem dados do utilizador.
        "HTTP-Referer": env.APP_URL || "https://localhost",
        "X-Title": "Catalogo Conversacional",
      },
    },
    {
      nome: "groq",
      chave: env.GROQ_API_KEY,
      url: "https://api.groq.com/openai/v1/chat/completions",
      modelo: env.GROQ_MODEL || "qwen/qwen3.8-27b",
      cabecalhosExtra: {},
    },
    {
      nome: "kafox",
      chave: env.KAFOX_API_KEY,
      // Host api.kafox.dev, modelo kafox-free confirmado 2026-12-22;
      // configurável por env como os outros.
      // provedor só entra no fallback quando KAFOX_MODEL está definido.
      url: `${String(env.KAFOX_BASE_URL || "https://api.kafox.dev/v1").replace(/\/$/, "")}/chat/completions`,
      modelo: env.KAFOX_MODEL || "kafox-free",
      cabecalhosExtra: {},
    },
  ];
  return lista.filter((p) => typeof p.chave === "string" && p.chave.trim().length > 0 && p.modelo)
    .map((p) => ({ ...p, chave: p.chave.trim() }));
}

/** Estado (sem valores) para o /api/saude. */
export function estadoProvedores(env = {}) {
  const configurados = new Set(provedoresConfigurados(env).map((p) => p.nome));
  return {
    openrouter: configurados.has("openrouter"),
    groq: configurados.has("groq"),
    kafox: configurados.has("kafox"),
    upstashVector: Boolean(env.UPSTASH_VECTOR_REST_URL && env.UPSTASH_VECTOR_REST_TOKEN),
  };
}

async function fetchComTimeout(fetchImpl, url, opcoes, timeoutMs) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...opcoes, signal: controlador.signal, redirect: "manual" });
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Pede uma resposta de chat ao primeiro provedor que responder.
 * @returns {Promise<{texto:string, provedor:string, modelo:string}|null>}
 *   null quando nenhum provedor está configurado ou todos falham — quem
 *   chama decide o fallback (no MVP: resumo local determinístico).
 */
export async function chamarIA({ env, fetchImpl, mensagens, timeoutMs = TIMEOUT_PADRAO_MS, log = () => {} }) {
  for (const provedor of provedoresConfigurados(env)) {
    try {
      const resposta = await fetchComTimeout(
        fetchImpl,
        provedor.url,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": "Mozilla/5.0 (compatible; PRODUTO/1.0)",
            authorization: `Bearer ${provedor.chave}`,
            ...provedor.cabecalhosExtra,
          },
          body: JSON.stringify({
            model: provedor.modelo,
            messages: mensagens,
            temperature: 0.3,
            // Resumo curto estruturado: teto baixo = resposta mais rápida
            // nos modelos gratuitos (2000 fazia a IA demorar ~1 min).
            max_tokens: 700,
          }),
        },
        timeoutMs,
      );
      if (!resposta.ok) {
        log("ia_provedor_falhou", { provedor: provedor.nome, estado: resposta.status });
        continue; // 401/403/429/5xx: tenta o próximo, sem expor detalhes
      }
      const dados = await resposta.json().catch(() => null);
      const texto = dados?.choices?.[0]?.message?.content?.trim();
      if (!texto) {
        log("ia_resposta_vazia", { provedor: provedor.nome });
        continue;
      }
      return { texto, provedor: provedor.nome, modelo: provedor.modelo };
    } catch (erro) {
      log("ia_provedor_erro", {
        provedor: provedor.nome,
        tipo: erro?.name === "AbortError" ? "timeout" : "rede",
      });
      continue;
    }
  }
  return null;
}

/**
 * Extrai {resumo, sugestoes} da resposta da IA. Aceita JSON puro, JSON dentro
 * de bloco de código ou texto livre (vira o resumo). Nunca rebenta.
 */
export function interpretarRespostaIA(texto) {
  const limpo = String(texto ?? "").trim();
  const candidato = limpo.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const obj = JSON.parse(candidato);
    if (obj && typeof obj.resumo === "string" && obj.resumo.trim()) {
      return {
        resumo: obj.resumo.trim().slice(0, 1200),
        sugestoes: Array.isArray(obj.sugestoes)
          ? obj.sugestoes.filter((s) => typeof s === "string").map((s) => s.trim()).filter(Boolean).slice(0, 3)
          : [],
      };
    }
  } catch {
    // texto livre abaixo
  }
  return { resumo: limpo.slice(0, 1200), sugestoes: [] };
}

/** Preços (Kz) mencionados num texto: "750 KZ", "3.400 kz", "150 mil". */
export function precosMencionados(texto) {
  const precos = [];
  const padrao = /(\d[\d.\s]*\d|\d)\s*(mil\s*)?(kz|kwanzas?)\b/gi;
  for (const m of String(texto ?? "").matchAll(padrao)) {
    const base = Number(m[1].replace(/[.\s]/g, ""));
    if (Number.isFinite(base)) precos.push(m[2] ? base * 1000 : base);
  }
  return precos;
}

/**
 * Validação anti-invenção do resumo da IA no servidor (o frontend repete
 * a mesma verificação): preços têm de existir nos candidatos/pergunta e
 * não pode haver links, e-mails nem telefones — contactos vêm dos
 * cartões do catálogo, nunca do texto gerado.
 */
export function resumoIaValido(resumo, precosValidos) {
  const texto = String(resumo ?? "");
  if (!texto.trim()) return false;
  if (/https?:\/\/|www\.|\[[^\]]*\]\([^)]*\)|[\w.+-]+@[\w-]+\.[\w.]+/i.test(texto)) return false;
  const sequencias = texto.match(/\+?\d[\d\s.-]{7,}\d/g) ?? [];
  if (sequencias.some((s) => s.replace(/\D/g, "").length >= 9)) return false;
  const validos = new Set(precosValidos);
  return precosMencionados(texto).every((p) => validos.has(p));
}

// ---------------------------------------------------------------------------
// Upstash Vector
// ---------------------------------------------------------------------------

/**
 * Consulta o índice vetorial. Com `texto` usa /query-data (índice com modelo
 * de embeddings, ex.: BGE_M3 — o Upstash gera o vetor); com `vetor` usa
 * /query. Devolve resultados normalizados, sem o vetor de cada item.
 * Lança Error com `codigo` para o handler traduzir em erro simples em PT.
 */
export async function consultarUpstash({ env, fetchImpl, texto, vetor, topK, filtro, namespace, timeoutMs = TIMEOUT_PADRAO_MS, log = () => {} }) {
  const base = String(env.UPSTASH_VECTOR_REST_URL || "").replace(/\/$/, "");
  const token = env.UPSTASH_VECTOR_REST_TOKEN;
  if (!base || !token) {
    const e = new Error("vetorial não configurado");
    e.codigo = "vetorial_nao_configurado";
    throw e;
  }
  const porTexto = typeof texto === "string" && texto.length > 0;
  const corpo = {
    topK,
    includeMetadata: true,
    includeData: true,
    ...(porTexto ? { data: texto } : { vector: vetor }),
    ...(filtro ? { filter: filtro } : {}),
    ...(namespace ? { namespace } : {}),
  };
  let resposta;
  try {
    resposta = await fetchComTimeout(
      fetchImpl,
      `${base}/${porTexto ? "query-data" : "query"}`,
      {
        method: "POST",
        headers: { "content-type": "application/json",
            "user-agent": "Mozilla/5.0 (compatible; PRODUTO/1.0)", authorization: `Bearer ${token}` },
        body: JSON.stringify(corpo),
      },
      timeoutMs,
    );
  } catch {
    const e = new Error("vetorial inacessível");
    e.codigo = "vetorial_indisponivel";
    throw e;
  }
  if (!resposta.ok) {
    log("upstash_falhou", { estado: resposta.status });
    const e = new Error("vetorial falhou");
    e.codigo = "vetorial_indisponivel";
    throw e;
  }
  const dados = await resposta.json().catch(() => null);
  const lista = Array.isArray(dados?.result) ? dados.result : [];
  return lista.map((item) => ({
    id: item?.id != null ? String(item.id) : null,
    score: typeof item?.score === "number" ? item.score : null,
    metadata: item?.metadata && typeof item.metadata === "object" ? item.metadata : {},
    data: typeof item?.data === "string" ? item.data : null,
    // vector omitido de propósito: pesado e inútil para o browser.
  }));
}

// ---------------------------------------------------------------------------
// Visão (pesquisa por foto) — modelos gratuitos com entrada de imagem,
// confirmados 2026-12-28. Ordem: Groq (já ligado, teto baixo) -> Kafox
// (5M tokens/dia free) -> OpenRouter :free (50/dia). Todos substituíveis
// por env: GROQ_VISION_MODEL, KAFOX_VISION_MODEL, OPENROUTER_VISION_MODEL.
// A foto vai em data URL e nunca é guardada nem registada em log.
// ---------------------------------------------------------------------------

export function provedoresVisao(env = {}) {
  const lista = [
    {
      nome: "groq",
      chave: env.GROQ_API_KEY,
      url: "https://api.groq.com/openai/v1/chat/completions",
      modelo: env.GROQ_VISION_MODEL || env.GROQ_MODEL || "qwen/qwen3.8-27b",
      cabecalhosExtra: {},
    },
    {
      nome: "kafox",
      chave: env.KAFOX_API_KEY,
      url: `${String(env.KAFOX_BASE_URL || "https://api.kafox.dev/v1").replace(/\/$/, "")}/chat/completions`,
      modelo: env.KAFOX_VISION_MODEL || "qwen/qwen3.8-27b (free)",
      cabecalhosExtra: {},
    },
    {
      nome: "openrouter",
      chave: env.OPENROUTER_API_KEY,
      url: "https://openrouter.ai/api/v1/chat/completions",
      modelo: env.OPENROUTER_VISION_MODEL || "google/gemma-4-31b-it:free",
      cabecalhosExtra: {
        "HTTP-Referer": env.APP_URL || "https://localhost",
        "X-Title": "Catalogo Conversacional",
      },
    },
  ];
  return lista
    .filter((p) => typeof p.chave === "string" && p.chave.trim().length > 0 && p.modelo)
    .map((p) => ({ ...p, chave: p.chave.trim() }));
}

/**
 * Identifica o produto de uma foto (data URL validada por quem chama).
 * @returns {Promise<{texto:string, provedor:string, modelo:string}|null>}
 */
export async function chamarVisao({ env, fetchImpl, imagemDataUrl, timeoutMs = 25_000, log = () => {} }) {
  const mensagens = [
    {
      role: "system",
      content:
        "Identificas o produto principal de uma foto para pesquisa num catálogo de lojas em Luanda, Angola. " +
        "Respondes só com JSON válido: {\"termo\":\"nome curto do produto em português, 1-4 palavras\",\"descricao\":\"frase curta do que vês\"}. " +
        "Se não houver produto identificável, termo fica vazio. Nunca inventes marca nem preço.",
    },
    {
      role: "user",
      content: [
        { type: "text", text: "Que produto é este? Responde só com o JSON pedido." },
        { type: "image_url", image_url: { url: imagemDataUrl } },
      ],
    },
  ];
  for (const provedor of provedoresVisao(env)) {
    try {
      const resposta = await fetchComTimeout(
        fetchImpl,
        provedor.url,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": "Mozilla/5.0 (compatible; PRODUTO/1.0)",
            authorization: `Bearer ${provedor.chave}`,
            ...provedor.cabecalhosExtra,
          },
          body: JSON.stringify({
            model: provedor.modelo,
            messages: mensagens,
            temperature: 0.1,
            max_tokens: 300,
          }),
        },
        timeoutMs,
      );
      if (!resposta.ok) {
        log("visao_provedor_falhou", { provedor: provedor.nome, estado: resposta.status });
        continue;
      }
      const dados = await resposta.json().catch(() => null);
      const texto = dados?.choices?.[0]?.message?.content?.trim();
      if (!texto) {
        log("visao_resposta_vazia", { provedor: provedor.nome });
        continue;
      }
      return { texto, provedor: provedor.nome, modelo: provedor.modelo };
    } catch (erro) {
      log("visao_provedor_erro", {
        provedor: provedor.nome,
        tipo: erro?.name === "AbortError" ? "timeout" : "rede",
      });
      continue;
    }
  }
  return null;
}

/** Extrai {termo, descricao} da resposta de visão. Nunca rebenta. */
export function interpretarRespostaVisao(texto) {
  const limpo = String(texto ?? "").trim();
  const candidato = limpo.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const tentar = (t) => {
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj.termo === "string") {
        return {
          termo: obj.termo.trim().replace(/\s+/g, " ").slice(0, 80),
          descricao: typeof obj.descricao === "string" ? obj.descricao.trim().slice(0, 200) : "",
        };
      }
    } catch { /* segue */ }
    return null;
  };
  const direto = tentar(candidato);
  if (direto) return direto;
  const m = candidato.match(/\{[\s\S]*\}/);
  if (m) {
    const dentro = tentar(m[0]);
    if (dentro) return dentro;
  }
  // Texto livre curto pode ser o próprio termo ("arroz branco").
  if (limpo && limpo.length <= 60 && !/[.!?\n]/.test(limpo)) {
    return { termo: limpo.replace(/\s+/g, " "), descricao: "" };
  }
  return { termo: "", descricao: "" };
}
