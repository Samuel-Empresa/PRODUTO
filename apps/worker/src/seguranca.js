// Segurança transversal do Worker: CORS restrito, rate limit por IP,
// respostas/Erros uniformes em português e leitura limitada do corpo.
//
// Princípios (seguranca_plataforma.md):
//  - chaves só no Worker; o browser nunca as vê;
//  - validar tudo no servidor, não confiar no frontend;
//  - erros simples em português, sem detalhes internos nem dados sensíveis;
//  - logs sem pergunta completa, sem IP completo em claro nas respostas.

export const CABECALHOS_SEGURANCA = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

export function respostaJson(dados, estado = 200, cabecalhosExtra = {}) {
  return new Response(JSON.stringify(dados), {
    status: estado,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...CABECALHOS_SEGURANCA,
      ...cabecalhosExtra,
    },
  });
}

/** Erro uniforme: { ok:false, erro:{ codigo, mensagem } } — sempre em PT. */
export function respostaErro(estado, codigo, mensagem, cabecalhosExtra = {}) {
  return respostaJson({ ok: false, erro: { codigo, mensagem } }, estado, cabecalhosExtra);
}

// ---------------------------------------------------------------------------
// CORS restrito e configurável
// ---------------------------------------------------------------------------

const ORIGENS_DEV = ["http://localhost:4321", "http://127.0.0.1:4321"];

/**
 * Origens permitidas: env ALLOWED_ORIGINS (lista separada por vírgulas).
 * Sem env, só desenvolvimento local (Astro em :4321). "*" nunca é aceite
 * implicitamente — se for mesmo preciso, tem de estar escrito no env.
 */
export function origensPermitidas(env = {}) {
  const bruto = String(env.ALLOWED_ORIGINS || "").trim();
  if (!bruto) return [...ORIGENS_DEV];
  return bruto.split(",").map((o) => o.trim()).filter(Boolean);
}

/**
 * @returns {{permitida:boolean, cabecalhos:Object}}
 * Pedidos sem Origin (curl, app nativa, servidor) não são CORS: passam,
 * sem cabeçalhos CORS. Com Origin fora da lista: não permitida.
 */
export function avaliarCors(request, env) {
  const origem = request.headers.get("origin");
  if (!origem) return { permitida: true, cabecalhos: {} };
  const permitidas = origensPermitidas(env);
  if (!permitidas.includes(origem) && !permitidas.includes("*")) {
    return { permitida: false, cabecalhos: {} };
  }
  return {
    permitida: true,
    cabecalhos: {
      "access-control-allow-origin": permitidas.includes("*") ? "*" : origem,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      // authorization: token da sessão Supabase da app da assistente
      // (/api/assistente/*). Origens continuam restritas à lista.
      "access-control-allow-headers": "content-type, authorization",
      "access-control-max-age": "86400",
      vary: "Origin",
    },
  };
}

// ---------------------------------------------------------------------------
// Rate limit básico por IP (janela fixa, em memória do isolate)
// ---------------------------------------------------------------------------

/**
 * Limitador simples por IP. Limitação conhecida: a memória é por isolate do
 * Worker, por isso em produção isto é uma primeira barreira — a barreira
 * a sério é uma regra de Rate Limiting/WAF da Cloudflare à frente do Worker
 * (ver README). Chega para travar abuso óbvio e proteger as quotas gratuitas.
 */
export function criarLimitador({ limitePorMinuto = 100, agora = () => Date.now() } = {}) {
  const janelas = new Map(); // ip -> { inicio, contagem }
  return {
    verificar(ip) {
      const t = agora();
      const janela = janelas.get(ip);
      if (!janela || t - janela.inicio >= 60_000) {
        janelas.set(ip, { inicio: t, contagem: 1 });
        // Limpeza ocasional para o Map não crescer sem fim.
        if (janelas.size > 10_000) {
          for (const [chave, valor] of janelas) {
            if (t - valor.inicio >= 60_000) janelas.delete(chave);
          }
        }
        return { permitido: true, restantes: limitePorMinuto - 1, tentarEmSegundos: 0 };
      }
      janela.contagem += 1;
      if (janela.contagem > limitePorMinuto) {
        return {
          permitido: false,
          restantes: 0,
          tentarEmSegundos: Math.max(1, Math.ceil((60_000 - (t - janela.inicio)) / 1000)),
        };
      }
      return { permitido: true, restantes: limitePorMinuto - janela.contagem, tentarEmSegundos: 0 };
    },
  };
}

export function ipDoPedido(request) {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "desconhecido"
  );
}

// ---------------------------------------------------------------------------
// Corpo do pedido
// ---------------------------------------------------------------------------

export const LIMITE_CORPO_BYTES = 64 * 1024;

/**
 * Lê e valida JSON com teto de tamanho. Devolve { dados } ou { erro: Response }.
 */
export async function lerJson(request, cabecalhosCors = {}, limiteBytes = LIMITE_CORPO_BYTES) {
  const tipo = request.headers.get("content-type") || "";
  if (!tipo.toLowerCase().includes("application/json")) {
    return {
      erro: respostaErro(415, "formato_invalido", "Envia os dados em JSON.", cabecalhosCors),
    };
  }
  const declarado = Number(request.headers.get("content-length") || 0);
  if (declarado > limiteBytes) {
    return {
      erro: respostaErro(413, "pedido_demasiado_grande", "O pedido é demasiado grande.", cabecalhosCors),
    };
  }
  const texto = await request.text();
  if (texto.length > limiteBytes) {
    return {
      erro: respostaErro(413, "pedido_demasiado_grande", "O pedido é demasiado grande.", cabecalhosCors),
    };
  }
  try {
    const dados = JSON.parse(texto);
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new Error("não é objeto");
    return { dados };
  } catch {
    return {
      erro: respostaErro(400, "json_invalido", "Não consegui ler os dados enviados.", cabecalhosCors),
    };
  }
}

/** Inteiro de env com limites; valor inválido cai no defeito. */
export function inteiroEnv(valor, defeito, min, max) {
  const n = Number.parseInt(String(valor ?? ""), 10);
  if (!Number.isFinite(n)) return defeito;
  return Math.min(max, Math.max(min, n));
}
