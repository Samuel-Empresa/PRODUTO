// Backend da ligação Samantha <-> plataforma: chat autenticado da app
// instalada (baixar, instalar e conversar, sem chaves para a pessoa).
//
// Como funciona:
//  - A app faz login no Supabase Auth e manda o token da sessão em
//    Authorization: Bearer <token>. O Worker valida o token chamando
//    GET {SUPABASE_URL}/auth/v1/user (apikey = service_role, só aqui).
//    Ligar a conta ChatGPT/Gemini da pessoa é opcional e não passa por
//    aqui: este é o caminho por defeito, servido pelo nosso gestor de
//    provedores (Groq -> Kafox -> OpenRouter, quotas gratuitas).
//  - Quota por utilizador/dia (dia de Luanda): limite do perfil
//    (assistant_profiles.quota_diaria, migração 0011) ou do env
//    ASSISTENTE_QUOTA_DIARIA_DEFEITO (defeito 30); uso contado dos
//    eventos de sucesso em assistant_usage_events. Sem a migração
//    aplicada (ou Supabase em baixo), cai para contador em memória do
//    isolate + limite do env, e quota.fonteQuota diz qual foi ("supabase"
//    ou "memoria") — nunca fingimos uma contagem que não temos.
//  - Contabilidade sem conteúdo: assistant_usage_events guarda só
//    utilizador, provedor, modelo, sucesso e latência. A conversa e o
//    token nunca vão para logs nem para a base de dados.
//  - Honestidade de limites: este chat conversa e ajuda a pensar; não
//    executa ações no PC/telemóvel da pessoa (isso é a app instalada /
//    Pi). O system prompt diz isso à IA e ela não deve fingir o contrário.

import { chamarIA } from "./provedores.js";
import { inicioDiaLuanda, lerGestor, resolverProvedores } from "./gestor-provedores.js";
import { inteiroEnv, lerJson, respostaErro, respostaJson } from "./seguranca.js";

export const QUOTA_DIARIA_DEFEITO = 30;
export const MAX_MENSAGENS = 20;
export const MAX_CARACTERES_MENSAGEM = 4_000;
// 20 mensagens x 4000 caracteres em UTF-8 não cabem nos 64 KB habituais.
const LIMITE_CORPO_CHAT_BYTES = 256 * 1024;
const TIMEOUT_AUTH_MS = 5_000;
const TIMEOUT_SUPABASE_MS = 2_500;

const TONS = {
  natural: "natural e caloroso, como uma parceira prática",
  direto: "direto e curto, sem rodeios",
  caloroso: "caloroso e encorajador",
  formal: "formal e educado",
  divertido: "leve e bem-humorado, sem exagerar",
  calmo: "calmo e paciente",
};

// ---------------------------------------------------------------------------
// Saneamento de nome/tom/mensagens
// ---------------------------------------------------------------------------

/** Nome da assistente saneado (variável por utilizador); defeito Samantha. */
export function sanearNomeAssistente(valor) {
  if (typeof valor !== "string") return "Samantha";
  const limpo = valor
    .replace(/[^\p{L}\p{N} '-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
  return limpo || "Samantha";
}

/** Tom saneado por lista branca (nunca texto livre dentro do system prompt). */
export function sanearTom(valor) {
  return typeof valor === "string" && Object.hasOwn(TONS, valor.trim().toLowerCase())
    ? valor.trim().toLowerCase()
    : "natural";
}

/**
 * Valida as mensagens do cliente. Devolve { mensagens } saneadas ou
 * { erro: mensagem PT }. Papel "system" do cliente é recusado: o system
 * prompt é nosso, sempre.
 */
export function validarMensagens(brutas) {
  if (!Array.isArray(brutas) || brutas.length === 0 || brutas.length > MAX_MENSAGENS) {
    return { erro: `Envia entre 1 e ${MAX_MENSAGENS} mensagens.` };
  }
  const mensagens = [];
  for (const m of brutas) {
    if (!m || typeof m !== "object" || Array.isArray(m)) {
      return { erro: "Uma das mensagens não é válida." };
    }
    if (m.role !== "user" && m.role !== "assistant") {
      return { erro: "Só são aceites mensagens tuas e da assistente." };
    }
    if (typeof m.content !== "string" || !m.content.trim()) {
      return { erro: "Uma das mensagens está vazia." };
    }
    if (m.content.length > MAX_CARACTERES_MENSAGEM) {
      return { erro: `Cada mensagem pode ter no máximo ${MAX_CARACTERES_MENSAGEM} caracteres.` };
    }
    mensagens.push({ role: m.role, content: m.content.trim() });
  }
  if (mensagens[mensagens.length - 1].role !== "user") {
    return { erro: "A última mensagem tem de ser tua." };
  }
  return { mensagens };
}

function promptSistema(nomeAssistente, tom) {
  return (
    `És ${nomeAssistente}, a assistente pessoal de quem está a falar contigo. ` +
    "Respondes em português simples e claro (português de Angola quando natural), " +
    `com um tom ${TONS[tom]}. Sê prática e relevante: responde ao que foi pedido, ` +
    "sem encher. Se não souberes uma coisa, diz que não sabes em vez de inventares " +
    "factos, preços, datas ou contactos. Nunca peças senhas, chaves ou códigos. " +
    "Limites honestos: neste chat consegues conversar, explicar, ajudar a pensar, " +
    "escrever e planear. Não tens acesso ao computador nem ao telemóvel da pessoa " +
    "a partir daqui e não executas ações neles — isso é trabalho da app instalada " +
    "(o Pi no aparelho) quando estiver ligada. Nunca finjas que executaste, abriste, " +
    "enviaste ou guardaste alguma coisa; se te pedirem uma ação no aparelho, explica " +
    "com simplicidade o que consegues fazer aqui e o que fica para a app instalada."
  );
}

// ---------------------------------------------------------------------------
// Supabase (Auth + PostgREST) — service_role só no Worker, nunca em logs
// ---------------------------------------------------------------------------

export function contasConfiguradas(env = {}) {
  return Boolean(
    typeof env.SUPABASE_URL === "string" &&
      env.SUPABASE_URL.trim() &&
      typeof env.SUPABASE_SERVICE_ROLE_KEY === "string" &&
      env.SUPABASE_SERVICE_ROLE_KEY.trim(),
  );
}

function baseSupabase(env) {
  return String(env.SUPABASE_URL || "").replace(/\/$/, "");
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
 * Autentica o pedido. Devolve { utilizador: {id, email} } ou
 * { erro: Response } já pronta (401/503 em PT). O token nunca é registado.
 */
export async function autenticar(request, env, deps, cors) {
  const cabecalho = request.headers.get("authorization") || "";
  const correspondencia = /^Bearer\s+(\S+)$/i.exec(cabecalho.trim());
  if (!correspondencia || correspondencia[1].length > 8_192) {
    return {
      erro: respostaErro(
        401,
        "sessao_em_falta",
        "Inicia sessão para falar com a assistente.",
        cors,
      ),
    };
  }
  if (!contasConfiguradas(env)) {
    return {
      erro: respostaErro(
        503,
        "conta_nao_ligada",
        "A conta ainda não está ligada neste serviço. Tenta mais tarde.",
        cors,
      ),
    };
  }
  let resposta;
  try {
    resposta = await fetchComTimeout(
      deps.fetchImpl,
      `${baseSupabase(env)}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${correspondencia[1]}`,
        },
      },
      TIMEOUT_AUTH_MS,
    );
  } catch {
    deps.log("assistente_auth_erro", { tipo: "rede" });
    return {
      erro: respostaErro(
        503,
        "sessao_indisponivel",
        "Não consegui confirmar a tua sessão agora. Tenta outra vez daqui a pouco.",
        cors,
      ),
    };
  }
  if (resposta.status === 401 || resposta.status === 403) {
    return {
      erro: respostaErro(
        401,
        "sessao_invalida",
        "A tua sessão expirou ou não é válida. Inicia sessão outra vez.",
        cors,
      ),
    };
  }
  if (!resposta.ok) {
    deps.log("assistente_auth_erro", { estado: resposta.status });
    return {
      erro: respostaErro(
        503,
        "sessao_indisponivel",
        "Não consegui confirmar a tua sessão agora. Tenta outra vez daqui a pouco.",
        cors,
      ),
    };
  }
  const dados = await resposta.json().catch(() => null);
  if (!dados || typeof dados.id !== "string" || !dados.id) {
    return {
      erro: respostaErro(
        401,
        "sessao_invalida",
        "A tua sessão expirou ou não é válida. Inicia sessão outra vez.",
        cors,
      ),
    };
  }
  return {
    utilizador: {
      id: dados.id,
      email: typeof dados.email === "string" ? dados.email : null,
    },
  };
}

/** Pedido PostgREST com service_role. Erro de rede -> null (best-effort). */
async function pedidoRest(env, fetchImpl, caminho, opcoes = {}) {
  try {
    return await fetchComTimeout(
      fetchImpl,
      `${baseSupabase(env)}/rest/v1/${caminho}`,
      {
        ...opcoes,
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          "content-type": "application/json",
          ...(opcoes.headers ?? {}),
        },
      },
      TIMEOUT_SUPABASE_MS,
    );
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Quota diária por utilizador (Supabase se a 0011 estiver aplicada;
// senão memória do isolate — fonteQuota diz qual)
// ---------------------------------------------------------------------------

const usoMemoria = new Map(); // "userId|inicioDiaLuanda" -> sucessos hoje

/** Para testes: limpa o contador em memória do isolate. */
export function limparQuotaMemoriaAssistente() {
  usoMemoria.clear();
}

function chaveMemoria(utilizadorId, agoraMs) {
  return `${utilizadorId}|${inicioDiaLuanda(agoraMs)}`;
}

function registarSucessoMemoria(utilizadorId, agoraMs) {
  const chave = chaveMemoria(utilizadorId, agoraMs);
  usoMemoria.set(chave, (usoMemoria.get(chave) ?? 0) + 1);
  if (usoMemoria.size > 10_000) {
    const hoje = inicioDiaLuanda(agoraMs);
    for (const k of usoMemoria.keys()) {
      if (Number(k.split("|").pop()) < hoje) usoMemoria.delete(k);
    }
  }
}

function limiteEnv(env) {
  return inteiroEnv(env.ASSISTENTE_QUOTA_DIARIA_DEFEITO, QUOTA_DIARIA_DEFEITO, 1, 10_000);
}

function montarQuota({ limite, usadas, fonteQuota }) {
  return {
    limite,
    usadas,
    restantes: Math.max(0, limite - usadas),
    fonteQuota,
  };
}

/**
 * Lê perfil + uso de hoje. Devolve { quota, perfil } onde perfil é
 * { nomeAssistente, tom, plano } (plano null quando a 0011 ainda não
 * está aplicada — não inventamos plano). Qualquer falha das tabelas
 * cai para memória + limite do env, sem bloquear a conversa.
 */
export async function lerQuotaAssistente({ env, fetchImpl, utilizadorId, agora = () => Date.now(), log = () => {} }) {
  const t = agora();
  const perfilDefeito = { nomeAssistente: "Samantha", tom: "natural", plano: null };
  const fallback = () => ({
    quota: montarQuota({
      limite: limiteEnv(env),
      usadas: usoMemoria.get(chaveMemoria(utilizadorId, t)) ?? 0,
      fonteQuota: "memoria",
    }),
    perfil: perfilDefeito,
  });

  const desde = new Date(inicioDiaLuanda(t)).toISOString();
  const id = encodeURIComponent(utilizadorId);
  const [respPerfil, respUso] = await Promise.all([
    pedidoRest(
      env,
      fetchImpl,
      `assistant_profiles?select=nome_assistente,tom,plano,quota_diaria&user_id=eq.${id}&limit=1`,
    ),
    pedidoRest(
      env,
      fetchImpl,
      `assistant_usage_events?select=id&user_id=eq.${id}&sucesso=eq.true` +
        `&criado_em=gte.${encodeURIComponent(desde)}&limit=1`,
      { headers: { prefer: "count=exact" } },
    ),
  ]);
  if (!respPerfil?.ok || !respUso?.ok) {
    // 404 = migração 0011 ainda não aplicada: memória, sem drama.
    log("assistente_quota_fallback", {
      estadoPerfil: respPerfil?.status ?? null,
      estadoUso: respUso?.status ?? null,
    });
    return fallback();
  }
  const perfis = await respPerfil.json().catch(() => null);
  if (!Array.isArray(perfis)) return fallback();
  const perfil = perfis[0] ?? null;

  // Contagem exata vem no content-range ("0-0/42" ou "*/0"); sem ele,
  // conta as linhas devolvidas (limit=1 subcontaria, por isso só como
  // último recurso quando o cabeçalho falta).
  let usadas = null;
  const intervalo = respUso.headers?.get?.("content-range") || "";
  const total = Number(intervalo.split("/").pop());
  if (Number.isFinite(total) && intervalo.includes("/")) usadas = total;
  if (usadas == null) {
    const linhas = await respUso.json().catch(() => null);
    if (!Array.isArray(linhas)) return fallback();
    usadas = linhas.length;
  }

  const quotaPerfil =
    perfil && Number.isInteger(perfil.quota_diaria) && perfil.quota_diaria > 0
      ? Math.min(perfil.quota_diaria, 100_000)
      : null;
  return {
    quota: montarQuota({
      limite: quotaPerfil ?? limiteEnv(env),
      usadas,
      fonteQuota: "supabase",
    }),
    perfil: perfil
      ? {
          nomeAssistente: sanearNomeAssistente(perfil.nome_assistente),
          tom: sanearTom(perfil.tom),
          plano: typeof perfil.plano === "string" ? perfil.plano : null,
        }
      : perfilDefeito,
  };
}

/**
 * Regista o uso (best-effort): só utilizador/provedor/modelo/sucesso/
 * latência — nunca conteúdo da conversa nem token. Falhar não parte a
 * resposta. Aguarda-se (timeout curto) para a contagem de quota do
 * pedido seguinte já incluir este.
 */
export async function registarUsoAssistente({
  env,
  fetchImpl,
  utilizadorId,
  provedor,
  modelo,
  sucesso,
  latenciaMs,
  log = () => {},
}) {
  const resposta = await pedidoRest(env, fetchImpl, "assistant_usage_events", {
    method: "POST",
    headers: { prefer: "return=minimal" },
    body: JSON.stringify({
      user_id: utilizadorId,
      provedor: provedor ?? null,
      modelo: modelo ?? null,
      sucesso: Boolean(sucesso),
      latencia_ms: latenciaMs == null ? null : Math.max(0, Math.round(latenciaMs)),
    }),
  });
  if (!resposta?.ok) {
    log("assistente_uso_falhou", { estado: resposta?.status ?? null });
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

export async function tratarAssistenteChat(request, env, deps, cors) {
  const { utilizador, erro: erroAuth } = await autenticar(request, env, deps, cors);
  if (erroAuth) return erroAuth;

  const { dados, erro: erroJson } = await lerJson(request, cors, LIMITE_CORPO_CHAT_BYTES);
  if (erroJson) return erroJson;

  const { mensagens, erro: erroMensagens } = validarMensagens(dados.mensagens);
  if (erroMensagens) {
    return respostaErro(400, "mensagens_invalidas", erroMensagens, cors);
  }
  if (
    (dados.nomeAssistente !== undefined && typeof dados.nomeAssistente !== "string") ||
    (dados.tom !== undefined && typeof dados.tom !== "string")
  ) {
    return respostaErro(400, "mensagens_invalidas", "O nome ou o tom enviados não são válidos.", cors);
  }

  const { quota, perfil } = await lerQuotaAssistente({
    env,
    fetchImpl: deps.fetchImpl,
    utilizadorId: utilizador.id,
    log: deps.log,
  });
  if (quota.restantes <= 0) {
    return respostaJson(
      {
        ok: false,
        erro: {
          codigo: "quota_esgotada",
          mensagem:
            "Já usaste as mensagens de hoje do plano gratuito. Volta amanhã, " +
            "ou liga a tua conta de IA na app se tiveres uma.",
        },
        quota: { ...quota, restantes: 0 },
      },
      429,
      cors,
    );
  }

  // Cliente manda; sem cliente, vale o perfil guardado; sem perfil, defeito.
  const nomeAssistente =
    dados.nomeAssistente !== undefined
      ? sanearNomeAssistente(dados.nomeAssistente)
      : perfil.nomeAssistente;
  const tom = dados.tom !== undefined ? sanearTom(dados.tom) : perfil.tom;

  const inicio = Date.now();
  const ia = await chamarIA({
    env,
    fetchImpl: deps.fetchImpl,
    mensagens: [{ role: "system", content: promptSistema(nomeAssistente, tom) }, ...mensagens],
    temperatura: 0.6,
    maxTokens: 1_000,
    log: deps.log,
    ctx: deps.ctx,
  });
  const latenciaMs = Date.now() - inicio;

  if (!ia) {
    await registarUsoAssistente({
      env,
      fetchImpl: deps.fetchImpl,
      utilizadorId: utilizador.id,
      provedor: null,
      modelo: null,
      sucesso: false,
      latenciaMs,
      log: deps.log,
    });
    return respostaJson(
      {
        ok: false,
        erro: {
          codigo: "assistente_indisponivel",
          mensagem:
            "Não consegui responder agora: nenhum serviço de IA respondeu. " +
            "Tenta outra vez daqui a pouco.",
        },
        quota,
      },
      502,
      cors,
    );
  }

  // Sucesso conta sempre na memória (continuidade se o Supabase cair a
  // meio do dia) e tenta registar no Supabase sem conteúdo.
  registarSucessoMemoria(utilizador.id, Date.now());
  await registarUsoAssistente({
    env,
    fetchImpl: deps.fetchImpl,
    utilizadorId: utilizador.id,
    provedor: ia.provedor,
    modelo: ia.modelo,
    sucesso: true,
    latenciaMs,
    log: deps.log,
  });

  const usadas = quota.usadas + 1;
  return respostaJson(
    {
      ok: true,
      resposta: ia.texto,
      provedor: ia.provedor,
      modelo: ia.modelo,
      quota: montarQuota({ limite: quota.limite, usadas, fonteQuota: quota.fonteQuota }),
    },
    200,
    cors,
  );
}

export async function tratarAssistenteEstado(request, env, deps, cors) {
  const { utilizador, erro: erroAuth } = await autenticar(request, env, deps, cors);
  if (erroAuth) return erroAuth;

  const [{ quota, perfil }, gestor] = await Promise.all([
    lerQuotaAssistente({
      env,
      fetchImpl: deps.fetchImpl,
      utilizadorId: utilizador.id,
      log: deps.log,
    }),
    lerGestor({ env, fetchImpl: deps.fetchImpl, log: deps.log }),
  ]);

  return respostaJson(
    {
      ok: true,
      utilizador: { id: utilizador.id, email: utilizador.email },
      perfil,
      quota,
      // Só nomes dos provedores chamáveis, na ordem da corrida.
      ordemProvedores: resolverProvedores(gestor.linhas, env, "texto", gestor.usoHoje).map(
        (p) => p.nome,
      ),
    },
    200,
    cors,
  );
}
