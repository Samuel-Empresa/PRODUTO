// Cache de necessidades (tabela need_cache no Supabase) — especificações
// §2.2: "Não usar IA em todas as chamadas — usar o cache para buscas
// comuns, IA apenas quando necessário."
//
// Como funciona:
//   1. A chave é a NECESSIDADE normalizada (termos canónicos PT-AO +
//      preço/perto/mais barato/stock/bairro), não a frase crua: "celular
//      semelhante ao S20 mais barato" e "fone parecido com o s20 mais
//      barato" são a mesma necessidade e partilham cache.
//   2. A chave inclui ainda a impressão digital dos resultados já
//      classificados (id+preço+stock dos primeiros): se um preço mudar,
//      o resumo em cache deixa de servir — nunca mostramos preço velho
//      como se fosse actual.
//   3. Lê-se ANTES de chamar a IA; grava-se DEPOIS, só respostas da IA
//      (resumo local não se cacheia: na próxima vez tentamos a IA outra
//      vez). TTL em expires_at (NEED_CACHE_TTL_SEGUNDOS, defeito 24 h).
//   4. Sem configuração ou com erro de rede, comporta-se como se o cache
//      não existisse — nunca bloqueia nem atrasa a resposta ao utilizador
//      além de um timeout curto.
//
// Acesso: PostgREST com a service_role key, SÓ no Worker (secret
// SUPABASE_SERVICE_ROLE_KEY). A tabela não tem leitura pública (RLS sem
// política pública no esquema inicial); a anon key nunca chega aqui e a
// service_role nunca sai do Worker (nem em respostas, nem em logs).

import { canonicalizarTermo, normalizarTexto } from "../../../packages/busca/src/index.js";

const TIMEOUT_MS = 2_500;
export const NEED_CACHE_TTL_DEFEITO = 86_400; // 24 h

export function needCacheConfigurado(env = {}) {
  return Boolean(
    typeof env.SUPABASE_URL === "string" &&
      env.SUPABASE_URL.length > 0 &&
      typeof env.SUPABASE_SERVICE_ROLE_KEY === "string" &&
      env.SUPABASE_SERVICE_ROLE_KEY.length > 0,
  );
}

/**
 * Chave da necessidade: mesma intenção dita de maneiras diferentes
 * (sinónimos, acentos, ordem dos termos) -> mesma chave.
 * resultados: lista já classificada (para a impressão digital de preços).
 */
export function chaveNecessidade(intencao, resultados = []) {
  const termos = [...new Set((intencao?.termos ?? []).map((t) => canonicalizarTermo(t)))]
    .sort()
    .join(" ");
  const partes = [
    `t:${termos}`,
    intencao?.precoMaxKz != null ? `max:${intencao.precoMaxKz}` : "",
    intencao?.precoMinKz != null ? `min:${intencao.precoMinKz}` : "",
    intencao?.precoAlvoKz != null ? `alvo:${intencao.precoAlvoKz}` : "",
    intencao?.querMaisBarato ? "barato:1" : "",
    intencao?.querPerto ? "perto:1" : "",
    intencao?.comStock ? "stock:1" : "",
    intencao?.querSemelhante ? `semelhante:${intencao.referencia ?? ""}` : "",
    intencao?.bairro ? `bairro:${normalizarTexto(intencao.bairro)}` : "",
    intencao?.quantidade != null ? `qtd:${intencao.quantidade}${intencao.unidade ?? ""}` : "",
  ].filter(Boolean);
  // Impressão digital dos resultados: id+preço+stock (distância fora —
  // depende de onde a pessoa está e o resumo não a cita como fixa).
  const digital = (Array.isArray(resultados) ? resultados : [])
    .slice(0, 10)
    .map((r) => `${r.id ?? r.nome ?? "?"}:${r.precoKz ?? ""}:${r.stock ?? ""}`)
    .join("|");
  return `${partes.join(";")}#${digital}`.slice(0, 500);
}

function baseSupabase(env) {
  return String(env.SUPABASE_URL || "").replace(/\/$/, "");
}

async function pedidoSupabase({ env, fetchImpl, caminho, opcoes = {}, log }) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(`${baseSupabase(env)}/rest/v1/${caminho}`, {
      ...opcoes,
      signal: controlador.signal,
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
        ...(opcoes.headers ?? {}),
      },
    });
  } catch (erro) {
    log?.("need_cache_erro", { tipo: erro?.name === "AbortError" ? "timeout" : "rede" });
    return null;
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Lê uma resposta em cache. Devolve { resumo, sugestoes, hits } ou null
 * (não configurado, não existe, expirado ou erro — tudo igual para quem
 * chama: segue para a IA). Incrementa hits em segundo plano (best-effort).
 */
export async function lerNeedCache({ env, fetchImpl, chave, agora = () => Date.now(), log = () => {}, ctx }) {
  if (!needCacheConfigurado(env) || !chave) return null;
  const consulta =
    `need_cache?need_key=eq.${encodeURIComponent(chave)}` +
    `&select=resposta,hits,expires_at&limit=1`;
  const resposta = await pedidoSupabase({ env, fetchImpl, caminho: consulta, log });
  if (!resposta?.ok) {
    if (resposta) log("need_cache_leitura_falhou", { estado: resposta.status });
    return null;
  }
  const linhas = await resposta.json().catch(() => null);
  const linha = Array.isArray(linhas) ? linhas[0] : null;
  if (!linha?.resposta || typeof linha.resposta.resumo !== "string") return null;
  if (linha.expires_at && Date.parse(linha.expires_at) <= agora()) {
    log("need_cache_expirado", {});
    return null; // expirado: a IA responde e grava por cima (upsert)
  }
  const hits = typeof linha.hits === "number" ? linha.hits : 0;
  const incrementar = pedidoSupabase({
    env,
    fetchImpl,
    caminho: `need_cache?need_key=eq.${encodeURIComponent(chave)}`,
    opcoes: {
      method: "PATCH",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify({ hits: hits + 1 }),
    },
    log,
  }).catch(() => null);
  if (ctx?.waitUntil) ctx.waitUntil(incrementar);
  // Sem ctx (testes): não espera pelo incremento — é estatística, não resposta.
  return {
    resumo: linha.resposta.resumo.slice(0, 1200),
    sugestoes: Array.isArray(linha.resposta.sugestoes)
      ? linha.resposta.sugestoes.filter((s) => typeof s === "string").slice(0, 3)
      : [],
    hits,
  };
}

/**
 * Grava (upsert por need_key) a resposta da IA com TTL. Best-effort:
 * falhar a gravar nunca falha o pedido. Devolve true se gravou.
 */
export async function gravarNeedCache({
  env,
  fetchImpl,
  chave,
  resumo,
  sugestoes,
  ttlSegundos = NEED_CACHE_TTL_DEFEITO,
  agora = () => Date.now(),
  log = () => {},
  ctx,
}) {
  if (!needCacheConfigurado(env) || !chave || !resumo || ttlSegundos <= 0) return false;
  const corpo = {
    need_key: chave,
    resposta: { resumo: String(resumo).slice(0, 1200), sugestoes: (sugestoes ?? []).slice(0, 3) },
    hits: 0,
    expires_at: new Date(agora() + ttlSegundos * 1000).toISOString(),
  };
  const gravar = pedidoSupabase({
    env,
    fetchImpl,
    caminho: "need_cache?on_conflict=need_key",
    opcoes: {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(corpo),
    },
    log,
  }).then((resposta) => {
    if (resposta && !resposta.ok) log("need_cache_gravacao_falhou", { estado: resposta.status });
    return Boolean(resposta?.ok);
  });
  if (ctx?.waitUntil) {
    ctx.waitUntil(gravar);
    return true; // aceite para gravar em segundo plano
  }
  return gravar;
}
