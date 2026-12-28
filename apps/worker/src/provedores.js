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
            max_tokens: 2000,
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
