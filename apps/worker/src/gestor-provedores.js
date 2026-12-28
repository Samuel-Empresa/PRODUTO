// Gestor de provedores de IA — nós somos o provedor da app web.
//
// Aprendizado do FreeLLMAPI (tashfeenahmed/freellmapi, MIT), sem depender
// dele nem o instalar: endpoint único nosso (este Worker), registo de
// provedores reordenável, failover com cooldown em 429/5xx/timeout e
// contabilidade de uso contra as quotas gratuitas. Implementação nossa,
// conceitos apenas — nenhum código dele foi copiado. Ver
// docs/gestor-provedores.md.
//
// Regras duras:
//  - Chaves vivem SÓ no env/secrets do Worker. A configuração (Supabase
//    ai_providers, gerida no Payload) guarda apenas o NOME da variável.
//  - O endereço de cada provedor está fixo aqui por slug conhecido: uma
//    linha de configuração adulterada nunca desvia uma chave para outro
//    sítio, e slug desconhecido é ignorado.
//  - Nada de chamar todos ao mesmo tempo: corrida COM ATRASO — o seguinte
//    só entra se o anterior não respondeu dentro do atraso (defeito 3 s)
//    ou falhou. Quem responde primeiro ganha; os outros são cancelados.
//  - Sem migração 0010 aplicada (ou Supabase em baixo), funciona com a
//    configuração por defeito abaixo. A app nunca parte por causa disto.
//  - Eventos de uso nunca levam perguntas, respostas, fotos nem chaves.

const TIMEOUT_CONFIG_MS = 1_500;
const CACHE_CONFIG_MS = 60_000;
export const ATRASO_CORRIDA_DEFEITO_MS = 3_000;
export const PRAZO_TOTAL_TEXTO_MS = 25_000; // página espera 30 s
export const PRAZO_TOTAL_VISAO_MS = 25_000;

// ---------------------------------------------------------------------------
// Definições conhecidas (endereço + variável da chave + modelo por defeito)
// ---------------------------------------------------------------------------

function cabecalhosOpenRouter(env) {
  return {
    "HTTP-Referer": env.APP_URL || "https://localhost",
    "X-Title": "Catalogo Conversacional",
  };
}

export const PROVEDORES_CONHECIDOS = {
  groq: {
    rotulo: "Groq",
    variavelChave: "GROQ_API_KEY",
    url: () => "https://api.groq.com/openai/v1/chat/completions",
    modeloDefeito: {
      texto: (env) => env.GROQ_MODEL || "qwen/qwen3.8-27b",
      visao: (env) => env.GROQ_VISION_MODEL || env.GROQ_MODEL || "qwen/qwen3.8-27b",
    },
    cabecalhosExtra: () => ({}),
  },
  kafox: {
    rotulo: "Kafox",
    variavelChave: "KAFOX_API_KEY",
    url: (env) =>
      `${String(env.KAFOX_BASE_URL || "https://api.kafox.dev/v1").replace(/\/$/, "")}/chat/completions`,
    modeloDefeito: {
      texto: (env) => env.KAFOX_MODEL || "kafox-free",
      visao: (env) => env.KAFOX_VISION_MODEL || "qwen/qwen3.8-27b (free)",
    },
    cabecalhosExtra: () => ({}),
  },
  openrouter: {
    rotulo: "OpenRouter",
    variavelChave: "OPENROUTER_API_KEY",
    url: () => "https://openrouter.ai/api/v1/chat/completions",
    modeloDefeito: {
      texto: (env) => env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-lightning:free",
      visao: (env) => env.OPENROUTER_VISION_MODEL || "google/gemma-4-31b-it:free",
    },
    cabecalhosExtra: cabecalhosOpenRouter,
  },
  // Candidatos futuros (catálogo aprendido do FreeLLMAPI): desativados no
  // registo e sem chave no Worker são simplesmente saltados.
  cerebras: {
    rotulo: "Cerebras",
    variavelChave: "CEREBRAS_API_KEY",
    url: () => "https://api.cerebras.ai/v1/chat/completions",
    modeloDefeito: { texto: (env) => env.CEREBRAS_MODEL || null },
    cabecalhosExtra: () => ({}),
  },
  mistral: {
    rotulo: "Mistral",
    variavelChave: "MISTRAL_API_KEY",
    url: () => "https://api.mistral.ai/v1/chat/completions",
    modeloDefeito: { texto: (env) => env.MISTRAL_MODEL || null },
    cabecalhosExtra: () => ({}),
  },
  cloudflare: {
    rotulo: "Cloudflare Workers AI",
    variavelChave: "CLOUDFLARE_AI_API_TOKEN",
    // Sem account id não há endereço: devolve null e o provedor é saltado.
    url: (env) =>
      env.CLOUDFLARE_ACCOUNT_ID
        ? `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`
        : null,
    modeloDefeito: { texto: (env) => env.CLOUDFLARE_AI_MODEL || null },
    cabecalhosExtra: () => ({}),
  },
};

/** Configuração por defeito (antes da migração 0010 / Supabase em baixo). */
export function configuracaoDefeito() {
  const linha = (slug, funcao, prioridade, extra = {}) => ({
    slug,
    nome: PROVEDORES_CONHECIDOS[slug]?.rotulo ?? slug,
    funcao,
    modelo: null,
    prioridade,
    ativo: true,
    timeout_ms: funcao === "visao" ? 15_000 : 12_000,
    atraso_corrida_ms: ATRASO_CORRIDA_DEFEITO_MS,
    quota_diaria: slug === "openrouter" ? 50 : null,
    variavel_chave: PROVEDORES_CONHECIDOS[slug]?.variavelChave ?? null,
    ...extra,
  });
  return [
    linha("groq", "texto", 10),
    linha("kafox", "texto", 20),
    linha("openrouter", "texto", 30),
    linha("groq", "visao", 10),
    linha("kafox", "visao", 20),
    linha("openrouter", "visao", 30),
    linha("cerebras", "texto", 40, { ativo: false }),
    linha("mistral", "texto", 50, { ativo: false }),
    linha("cloudflare", "texto", 60, { ativo: false }),
  ];
}

// ---------------------------------------------------------------------------
// Resolução: linhas de configuração + env -> provedores chamáveis
// ---------------------------------------------------------------------------

function inteiroEntre(valor, defeito, min, max) {
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : defeito;
}

/**
 * Transforma linhas de configuração nos provedores chamáveis de uma função,
 * ordenados por prioridade. Salta: inativo, slug desconhecido, sem chave
 * no Worker, sem endereço ou sem modelo. A chave vem sempre da variável
 * conhecida do slug (a linha pode confirmar o nome, nunca trocar o destino).
 */
export function resolverProvedores(linhas, env = {}, funcao, usoHoje = new Map()) {
  const resolvidos = [];
  for (const linha of Array.isArray(linhas) ? linhas : []) {
    if (!linha || linha.funcao !== funcao || linha.ativo === false) continue;
    const def = PROVEDORES_CONHECIDOS[linha.slug];
    if (!def || !def.modeloDefeito[funcao]) continue;
    const chave = env[def.variavelChave];
    if (typeof chave !== "string" || !chave.trim()) continue;
    const url = def.url(env);
    const modelo =
      (typeof linha.modelo === "string" && linha.modelo.trim()) || def.modeloDefeito[funcao](env);
    if (!url || !modelo) continue;
    resolvidos.push({
      nome: linha.slug,
      rotulo: typeof linha.nome === "string" && linha.nome ? linha.nome : def.rotulo,
      funcao,
      url,
      chave: chave.trim(),
      modelo,
      prioridade: inteiroEntre(linha.prioridade, 100, 0, 10_000),
      timeoutMs: inteiroEntre(linha.timeout_ms, 12_000, 1_000, 60_000),
      atrasoCorridaMs: inteiroEntre(linha.atraso_corrida_ms, ATRASO_CORRIDA_DEFEITO_MS, 0, 30_000),
      quotaDiaria:
        linha.quota_diaria == null ? null : inteiroEntre(linha.quota_diaria, null, 1, 10_000_000),
      usoHoje: usoHoje.get(`${linha.slug}|${funcao}`) ?? 0,
      cabecalhosExtra: def.cabecalhosExtra(env),
    });
  }
  return resolvidos.sort((a, b) => a.prioridade - b.prioridade || a.nome.localeCompare(b.nome));
}

// ---------------------------------------------------------------------------
// Leitura da configuração + uso do dia (Supabase, best-effort com cache)
// ---------------------------------------------------------------------------

let cacheGestor = null; // { em, linhas, usoHoje, fonte }
export function limparCacheGestor() {
  cacheGestor = null;
}

function gestorConfigurado(env = {}) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Início do dia em Luanda (UTC+1, sem horário de verão) em ms epoch. */
export function inicioDiaLuanda(agoraMs) {
  const luanda = new Date(agoraMs + 3_600_000);
  return Date.UTC(luanda.getUTCFullYear(), luanda.getUTCMonth(), luanda.getUTCDate()) - 3_600_000;
}

async function pedidoGestor(env, fetchImpl, caminho, opcoes = {}) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_CONFIG_MS);
  try {
    return await fetchImpl(`${String(env.SUPABASE_URL).replace(/\/$/, "")}/rest/v1/${caminho}`, {
      ...opcoes,
      signal: controlador.signal,
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
        ...(opcoes.headers ?? {}),
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Lê registo + uso de hoje. Qualquer falha (sem migração, sem rede, sem
 * service_role) devolve a configuração por defeito — nunca bloqueia a app.
 * Cache de 60 s por isolate para não martelar o Supabase.
 */
export async function lerGestor({ env = {}, fetchImpl, agora = () => Date.now(), log = () => {}, forcar = false }) {
  const t = agora();
  if (!forcar && cacheGestor && t - cacheGestor.em < CACHE_CONFIG_MS) return cacheGestor;
  let linhas = configuracaoDefeito();
  let usoHoje = new Map();
  let fonte = "defeito";
  if (gestorConfigurado(env) && fetchImpl) {
    const desde = new Date(inicioDiaLuanda(t)).toISOString();
    const [respConfig, respUso] = await Promise.all([
      pedidoGestor(
        env,
        fetchImpl,
        "ai_providers?select=slug,nome,funcao,modelo,prioridade,ativo,timeout_ms,atraso_corrida_ms,quota_diaria,variavel_chave&order=prioridade.asc",
      ),
      pedidoGestor(
        env,
        fetchImpl,
        `ai_provider_events?select=provedor,funcao&criado_em=gte.${encodeURIComponent(desde)}&limit=5000`,
      ),
    ]);
    if (respConfig?.ok) {
      const dados = await respConfig.json().catch(() => null);
      if (Array.isArray(dados) && dados.length > 0) {
        linhas = dados;
        fonte = "supabase";
      }
    } else if (respConfig) {
      // 404 = migração 0010 ainda não aplicada: defeito, sem drama.
      log("gestor_config_indisponivel", { estado: respConfig.status });
    }
    if (respUso?.ok) {
      const eventos = await respUso.json().catch(() => null);
      if (Array.isArray(eventos)) {
        for (const e of eventos) {
          const chave = `${e.provedor}|${e.funcao}`;
          usoHoje.set(chave, (usoHoje.get(chave) ?? 0) + 1);
        }
      }
    }
  }
  cacheGestor = { em: t, linhas, usoHoje, fonte };
  return cacheGestor;
}

/**
 * Regista um evento de uso (best-effort, segundo plano com ctx.waitUntil).
 * Falhar a registar nunca parte a resposta. Sem perguntas/respostas/chaves.
 */
export function registarEventoUso({ env = {}, fetchImpl, evento, ctx, log = () => {} }) {
  if (!gestorConfigurado(env) || !fetchImpl || !evento?.provedor) return Promise.resolve(false);
  const corpo = {
    provedor: evento.provedor,
    funcao: evento.funcao,
    modelo: evento.modelo ?? null,
    sucesso: Boolean(evento.sucesso),
    estado_http: evento.estadoHttp ?? null,
    erro_tipo: evento.erroTipo ?? null,
    latencia_ms: evento.latenciaMs == null ? null : Math.max(0, Math.round(evento.latenciaMs)),
  };
  const tarefa = pedidoGestor(env, fetchImpl, "ai_provider_events", {
    method: "POST",
    headers: { prefer: "return=minimal" },
    body: JSON.stringify(corpo),
  })
    .then((resp) => {
      if (resp && !resp.ok) log("gestor_evento_falhou", { estado: resp.status });
      return Boolean(resp?.ok);
    })
    .catch(() => false);
  if (ctx?.waitUntil) ctx.waitUntil(tarefa);
  return tarefa;
}

// ---------------------------------------------------------------------------
// Cooldown + contagem local (por isolate; protege quotas entre leituras)
// ---------------------------------------------------------------------------

const cooldowns = new Map(); // "slug|funcao" -> até quando (ms)
const tentativasLocais = new Map(); // "slug|funcao|diaLuanda" -> nº

export function limparEstadoGestor() {
  cooldowns.clear();
  tentativasLocais.clear();
  limparCacheGestor();
}

export function cooldownRestanteMs(slug, funcao, agoraMs) {
  const ate = cooldowns.get(`${slug}|${funcao}`) ?? 0;
  return Math.max(0, ate - agoraMs);
}

function aplicarCooldown(provedor, resultado, agoraMs) {
  let duracao = 0;
  if (resultado.estado === 429) {
    duracao = Math.min(resultado.retryAfterMs || 300_000, 1_800_000); // 5 min, teto 30
  } else if (resultado.estado >= 500 || resultado.erroTipo === "timeout") {
    duracao = 60_000;
  } else if (resultado.erroTipo === "rede") {
    duracao = 30_000;
  }
  if (duracao > 0) cooldowns.set(`${provedor.nome}|${provedor.funcao}`, agoraMs + duracao);
  return duracao;
}

function contarTentativaLocal(provedor, agoraMs) {
  const chave = `${provedor.nome}|${provedor.funcao}|${inicioDiaLuanda(agoraMs)}`;
  tentativasLocais.set(chave, (tentativasLocais.get(chave) ?? 0) + 1);
}

function tentativasLocaisHoje(provedor, agoraMs) {
  return tentativasLocais.get(`${provedor.nome}|${provedor.funcao}|${inicioDiaLuanda(agoraMs)}`) ?? 0;
}

// ---------------------------------------------------------------------------
// Motor de rota: corrida com atraso, primeiro sucesso ganha
// ---------------------------------------------------------------------------

/**
 * Executa `executar(provedor, signal)` sobre os provedores por prioridade.
 * O seguinte só entra após `atrasoCorridaMs` do anterior sem resposta, ou
 * imediatamente se o anterior falhar. Salta quem está em cooldown ou com
 * quota diária conhecida esgotada (uso do dia + tentativas locais).
 * `executar` devolve { ok:true, valor } ou
 * { ok:false, estado?, erroTipo?, retryAfterMs? } e deve respeitar o
 * signal (cancelamento quando outro ganha ou o prazo total acaba).
 * Devolve { valor, provedor } ou null (quem chama usa a reserva local).
 */
export async function executarRota({
  provedores,
  executar,
  prazoTotalMs = PRAZO_TOTAL_TEXTO_MS,
  agora = () => Date.now(),
  log = () => {},
  aoEvento = () => {},
}) {
  const t0 = agora();
  const candidatos = [];
  for (const p of provedores ?? []) {
    if (cooldownRestanteMs(p.nome, p.funcao, t0) > 0) {
      log("gestor_salta_cooldown", { provedor: p.nome, funcao: p.funcao });
      continue;
    }
    if (p.quotaDiaria != null && (p.usoHoje ?? 0) + tentativasLocaisHoje(p, t0) >= p.quotaDiaria) {
      log("gestor_salta_quota", { provedor: p.nome, funcao: p.funcao, quota: p.quotaDiaria });
      continue;
    }
    candidatos.push(p);
  }
  if (candidatos.length === 0) return null;

  return new Promise((resolve) => {
    let terminou = false;
    let proximoIndice = 0;
    let emCurso = 0;
    let temporizadorCorrida = null;
    const controladores = new Map(); // indice -> AbortController
    const registados = new Set(); // indices com evento já emitido

    const emitirEvento = (indice, provedor, campos) => {
      if (registados.has(indice)) return;
      registados.add(indice);
      aoEvento({
        provedor: provedor.nome,
        funcao: provedor.funcao,
        modelo: provedor.modelo,
        latenciaMs: agora() - campos.inicio,
        ...campos.evento,
      });
    };

    const terminar = (resultado) => {
      if (terminou) return;
      terminou = true;
      if (temporizadorCorrida) clearTimeout(temporizadorCorrida);
      clearTimeout(temporizadorPrazo);
      resolve(resultado);
    };

    const temporizadorPrazo = setTimeout(() => {
      // Prazo total: cancela quem ainda espera e cai para a reserva.
      for (const [indice, controlador] of controladores) {
        const provedor = candidatos[indice];
        emitirEvento(indice, provedor, {
          inicio: inicios.get(indice) ?? t0,
          evento: { sucesso: false, erroTipo: "timeout" },
        });
        aplicarCooldown(provedor, { erroTipo: "timeout" }, agora());
        controlador.abort();
      }
      log("gestor_prazo_total", { funcao: candidatos[0].funcao });
      terminar(null);
    }, prazoTotalMs);

    const inicios = new Map();

    const arrancarSeguinte = () => {
      if (terminou || proximoIndice >= candidatos.length) return;
      const indice = proximoIndice++;
      const provedor = candidatos[indice];
      const controlador = new AbortController();
      controladores.set(indice, controlador);
      inicios.set(indice, agora());
      emCurso++;
      contarTentativaLocal(provedor, agora());

      // Corrida com atraso: agenda o próximo; falha imediata antecipa-o.
      if (proximoIndice < candidatos.length) {
        temporizadorCorrida = setTimeout(arrancarSeguinte, provedor.atrasoCorridaMs);
      }

      Promise.resolve()
        .then(() => executar(provedor, controlador.signal))
        .then((resultado) => {
          emCurso--;
          controladores.delete(indice);
          if (terminou) return; // evento de cancelado já emitido pelo vencedor
          if (resultado?.ok) {
            emitirEvento(indice, provedor, {
              inicio: inicios.get(indice),
              evento: { sucesso: true, estadoHttp: resultado.estado ?? 200 },
            });
            // Cancela os perdedores ainda em curso (já consumiram pedido:
            // fica registado como cancelado, não como falha do provedor).
            for (const [outroIndice, outroControlador] of controladores) {
              emitirEvento(outroIndice, candidatos[outroIndice], {
                inicio: inicios.get(outroIndice) ?? t0,
                evento: { sucesso: false, erroTipo: "cancelado_apos_vitoria" },
              });
              outroControlador.abort();
            }
            terminar({ valor: resultado.valor, provedor });
            return;
          }
          const falha = resultado ?? { ok: false, erroTipo: "outro" };
          emitirEvento(indice, provedor, {
            inicio: inicios.get(indice),
            evento: {
              sucesso: false,
              estadoHttp: falha.estado ?? null,
              erroTipo:
                falha.erroTipo ??
                (falha.estado === 429 ? "http_429" : falha.estado >= 500 ? "http_5xx" : "outro"),
            },
          });
          aplicarCooldown(provedor, falha, agora());
          log("gestor_provedor_falhou", {
            provedor: provedor.nome,
            funcao: provedor.funcao,
            estado: falha.estado ?? null,
            tipo: falha.erroTipo ?? null,
          });
          if (proximoIndice < candidatos.length) {
            if (temporizadorCorrida) clearTimeout(temporizadorCorrida);
            arrancarSeguinte();
          } else if (emCurso === 0) {
            terminar(null);
          }
        })
        .catch(() => {
          // executar() não devia lançar; trata como falha de rede.
          emCurso--;
          controladores.delete(indice);
          if (terminou) return;
          emitirEvento(indice, provedor, {
            inicio: inicios.get(indice),
            evento: { sucesso: false, erroTipo: "rede" },
          });
          aplicarCooldown(provedor, { erroTipo: "rede" }, agora());
          if (proximoIndice < candidatos.length) {
            if (temporizadorCorrida) clearTimeout(temporizadorCorrida);
            arrancarSeguinte();
          } else if (emCurso === 0) {
            terminar(null);
          }
        });
    };

    arrancarSeguinte();
  });
}
