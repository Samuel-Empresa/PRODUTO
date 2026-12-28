// Provedores de IA (OpenAI-compatíveis) através do gestor de provedores
// (gestor-provedores.js): registo reordenável no Payload/Supabase, corrida
// com atraso sem desperdiçar créditos, cooldown e contabilidade de uso.
// Ordem por defeito: Groq -> Kafox -> OpenRouter (texto e visão).
// Proxy da busca vetorial do Upstash mais abaixo.
//
// As chaves vivem SÓ em env/secrets do Worker. Nunca são devolvidas em
// respostas, nunca vão para logs, nunca aparecem em mensagens de erro.

import {
  configuracaoDefeito,
  executarRota,
  lerGestor,
  registarEventoUso,
  resolverProvedores,
  PRAZO_TOTAL_TEXTO_MS,
  PRAZO_TOTAL_VISAO_MS,
} from "./gestor-provedores.js";

/** Provedores de texto chamáveis com a configuração por defeito (sync). */
export function provedoresConfigurados(env = {}) {
  return resolverProvedores(configuracaoDefeito(), env, "texto");
}

/** Provedores de visão chamáveis com a configuração por defeito (sync). */
export function provedoresVisao(env = {}) {
  return resolverProvedores(configuracaoDefeito(), env, "visao");
}

/** Estado (sem valores) para o /api/saude. */
export function estadoProvedores(env = {}) {
  const texto = new Set(provedoresConfigurados(env).map((p) => p.nome));
  return {
    groq: texto.has("groq"),
    kafox: texto.has("kafox"),
    openrouter: texto.has("openrouter"),
    cerebras: texto.has("cerebras"),
    mistral: texto.has("mistral"),
    cloudflare: texto.has("cloudflare"),
    upstashVector: Boolean(env.UPSTASH_VECTOR_REST_URL && env.UPSTASH_VECTOR_REST_TOKEN),
  };
}

async function fetchComTimeout(fetchImpl, url, opcoes, timeoutMs, signalExterno) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
  const aoAbortar = () => controlador.abort();
  if (signalExterno) {
    if (signalExterno.aborted) controlador.abort();
    else signalExterno.addEventListener("abort", aoAbortar, { once: true });
  }
  try {
    return await fetchImpl(url, { ...opcoes, signal: controlador.signal, redirect: "manual" });
  } finally {
    clearTimeout(temporizador);
    signalExterno?.removeEventListener?.("abort", aoAbortar);
  }
}

function retryAfterMs(resposta) {
  const bruto = resposta.headers?.get?.("retry-after");
  if (!bruto) return undefined;
  const segundos = Number(bruto);
  if (Number.isFinite(segundos)) return Math.max(0, segundos * 1000);
  const data = Date.parse(bruto);
  return Number.isFinite(data) ? Math.max(0, data - Date.now()) : undefined;
}

/**
 * Uma tentativa a um provedor. Devolve o formato do motor de rota:
 * { ok:true, valor:{texto,provedor,modelo}, estado } ou
 * { ok:false, estado?, erroTipo, retryAfterMs? }.
 */
async function tentarProvedor({ fetchImpl, provedor, mensagens, temperatura, maxTokens, signal, log, rotuloLog }) {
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
          temperature: temperatura,
          max_tokens: maxTokens,
        }),
      },
      provedor.timeoutMs,
      signal,
    );
    if (!resposta.ok) {
      log(`${rotuloLog}_provedor_falhou`, { provedor: provedor.nome, estado: resposta.status });
      return { ok: false, estado: resposta.status, retryAfterMs: retryAfterMs(resposta) };
    }
    const dados = await resposta.json().catch(() => null);
    const texto = dados?.choices?.[0]?.message?.content?.trim();
    if (!texto) {
      log(`${rotuloLog}_resposta_vazia`, { provedor: provedor.nome });
      return { ok: false, estado: resposta.status, erroTipo: "vazio" };
    }
    return {
      ok: true,
      estado: resposta.status,
      valor: { texto, provedor: provedor.nome, modelo: provedor.modelo },
    };
  } catch (erro) {
    const tipo = signal?.aborted
      ? "cancelado_apos_vitoria"
      : erro?.name === "AbortError"
        ? "timeout"
        : "rede";
    log(`${rotuloLog}_provedor_erro`, { provedor: provedor.nome, tipo });
    return { ok: false, erroTipo: tipo };
  }
}

async function chamarComGestor({ env, fetchImpl, funcao, mensagens, temperatura, maxTokens, prazoTotalMs, log, ctx, rotuloLog }) {
  const gestor = await lerGestor({ env, fetchImpl, log });
  const provedores = resolverProvedores(gestor.linhas, env, funcao, gestor.usoHoje);
  if (provedores.length === 0) return null;
  const resultado = await executarRota({
    provedores,
    prazoTotalMs,
    log,
    aoEvento: (evento) => registarEventoUso({ env, fetchImpl, evento, ctx, log }),
    executar: (provedor, signal) =>
      tentarProvedor({ fetchImpl, provedor, mensagens, temperatura, maxTokens, signal, log, rotuloLog }),
  });
  return resultado?.valor ?? null;
}

/**
 * Pede uma resposta de chat ao gestor de provedores (corrida com atraso).
 * @returns {Promise<{texto:string, provedor:string, modelo:string}|null>}
 *   null quando nenhum provedor está configurado ou todos falham — quem
 *   chama decide a reserva (resumo local determinístico).
 */
export async function chamarIA({
  env,
  fetchImpl,
  mensagens,
  log = () => {},
  ctx,
  // Opções de quem chama (ex.: chat da assistente pede mais margem);
  // defeitos são os do resumo da busca, para não partir quem já usa.
  temperatura = 0.3,
  maxTokens = 700,
}) {
  const temperaturaSegura =
    typeof temperatura === "number" && Number.isFinite(temperatura)
      ? Math.min(2, Math.max(0, temperatura))
      : 0.3;
  const maxTokensSeguro =
    Number.isInteger(maxTokens) && maxTokens > 0 ? Math.min(4_000, maxTokens) : 700;
  return chamarComGestor({
    env,
    fetchImpl,
    funcao: "texto",
    mensagens,
    temperatura: temperaturaSegura,
    // Resumo curto estruturado: teto baixo = resposta mais rápida
    // nos modelos gratuitos (2000 fazia a IA demorar ~1 min).
    maxTokens: maxTokensSeguro,
    prazoTotalMs: PRAZO_TOTAL_TEXTO_MS,
    log,
    ctx,
    rotuloLog: "ia",
  });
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
export async function consultarUpstash({ env, fetchImpl, texto, vetor, topK, filtro, namespace, timeoutMs = 12_000, log = () => {} }) {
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
// Visão (pesquisa por foto) — mesma rota do gestor, função "visao".
// Ordem por defeito Groq -> Kafox -> OpenRouter, corrida com atraso.
// A foto vai em data URL e nunca é guardada nem registada em log/evento.
// ---------------------------------------------------------------------------

/**
 * Identifica o produto de uma foto (data URL validada por quem chama).
 * @returns {Promise<{texto:string, provedor:string, modelo:string}|null>}
 */
export async function chamarVisao({ env, fetchImpl, imagemDataUrl, log = () => {}, ctx }) {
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
  return chamarComGestor({
    env,
    fetchImpl,
    funcao: "visao",
    mensagens,
    temperatura: 0.1,
    maxTokens: 300,
    prazoTotalMs: PRAZO_TOTAL_VISAO_MS,
    log,
    ctx,
    rotuloLog: "visao",
  });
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
