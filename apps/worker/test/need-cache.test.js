import { test } from "node:test";
import assert from "node:assert/strict";
import { criarHandler } from "../src/index.js";
import {
  chaveNecessidade,
  lerNeedCache,
  gravarNeedCache,
  needCacheConfigurado,
} from "../src/need-cache.js";
import { extrairIntencao, classificarResultados } from "../../../packages/busca/src/index.js";

const CANDIDATOS = [
  { id: "a", nome: "Arroz branco 1 kg", negocio: "Loja Kikolo", preco_kz: 700, stock: 12 },
  { id: "b", nome: "Arroz branco 1 kg", negocio: "Loja do Bairro", preco_kz: 780, stock: 3 },
];

const ENV_SUPABASE = {
  SUPABASE_URL: "https://projeto.exemplo",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
};

function pedido(corpo) {
  return new Request("https://worker.exemplo/api/busca-ia", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4" },
    body: JSON.stringify(corpo),
  });
}

/** Supabase falso em memória: GET/PATCH/POST sobre need_cache. */
function supabaseFalso() {
  const linhas = new Map();
  const chamadas = [];
  const fetchImpl = async (url, opcoes = {}) => {
    chamadas.push({ url, metodo: opcoes.method ?? "GET", opcoes });
    assert.equal(opcoes.headers.authorization, "Bearer service-role-secreta");
    const chave = decodeURIComponent(new URL(url).searchParams.get("need_key")?.replace(/^eq\./, "") ?? "");
    if ((opcoes.method ?? "GET") === "GET") {
      const linha = linhas.get(chave);
      return Response.json(linha ? [linha] : []);
    }
    if (opcoes.method === "PATCH") {
      const linha = linhas.get(chave);
      if (linha) linha.hits = JSON.parse(opcoes.body).hits;
      return new Response(null, { status: 204 });
    }
    if (opcoes.method === "POST") {
      assert.match(opcoes.headers.prefer, /merge-duplicates/);
      const corpo = JSON.parse(opcoes.body);
      linhas.set(corpo.need_key, { ...corpo });
      return new Response(null, { status: 201 });
    }
    return new Response(null, { status: 405 });
  };
  return { linhas, chamadas, fetchImpl };
}

test("chaveNecessidade: sinónimos e ordem dos termos = mesma chave; preço novo = chave nova", () => {
  const resultados = classificarResultados(CANDIDATOS, extrairIntencao("arroz"));
  const a = chaveNecessidade(extrairIntencao("celular semelhante ao S20 mais barato"), resultados);
  const b = chaveNecessidade(extrairIntencao("fone parecido com o s20 mais barato"), resultados);
  assert.equal(a, b);

  const c = chaveNecessidade(extrairIntencao("arroz mais barato"), resultados);
  const resultadosNovos = resultados.map((r) => ({ ...r, precoKz: r.precoKz + 50 }));
  const d = chaveNecessidade(extrairIntencao("arroz mais barato"), resultadosNovos);
  assert.notEqual(c, d); // preço mudou: resumo velho não serve

  const e = chaveNecessidade(extrairIntencao("arroz em Viana"), resultados);
  assert.match(e, /bairro:viana/);
});

test("need_cache: sem configuração não chama rede nenhuma", async () => {
  assert.equal(needCacheConfigurado({}), false);
  assert.equal(needCacheConfigurado(ENV_SUPABASE), true);
  const semRede = async () => { throw new Error("rede não devia ser chamada"); };
  assert.equal(await lerNeedCache({ env: {}, fetchImpl: semRede, chave: "x" }), null);
  assert.equal(
    await gravarNeedCache({ env: {}, fetchImpl: semRede, chave: "x", resumo: "r" }),
    false,
  );
});

test("need_cache: gravar com TTL e ler de volta; expirado não serve", async () => {
  const falso = supabaseFalso();
  const agora = () => Date.parse("2026-12-21T00:00:00Z");
  const gravou = await gravarNeedCache({
    env: ENV_SUPABASE,
    fetchImpl: falso.fetchImpl,
    chave: "t:arroz#digital",
    resumo: "O mais barato é 700 KZ.",
    sugestoes: ["Só o mais barato"],
    ttlSegundos: 3600,
    agora,
  });
  assert.equal(gravou, true);
  const linha = [...falso.linhas.values()][0];
  assert.equal(linha.expires_at, "2026-12-21T01:00:00.000Z"); // TTL aplicado
  assert.equal(linha.hits, 0);

  const lido = await lerNeedCache({
    env: ENV_SUPABASE, fetchImpl: falso.fetchImpl, chave: "t:arroz#digital", agora,
  });
  assert.equal(lido.resumo, "O mais barato é 700 KZ.");
  assert.deepEqual(lido.sugestoes, ["Só o mais barato"]);

  const depoisDoTtl = () => Date.parse("2026-12-21T02:00:00Z");
  assert.equal(
    await lerNeedCache({
      env: ENV_SUPABASE, fetchImpl: falso.fetchImpl, chave: "t:arroz#digital", agora: depoisDoTtl,
    }),
    null,
  );
});

test("need_cache: erro do Supabase cai para null/false, nunca rebenta", async () => {
  const fetchImpl = async () => new Response("{}", { status: 500 });
  assert.equal(
    await lerNeedCache({ env: ENV_SUPABASE, fetchImpl, chave: "x" }),
    null,
  );
  assert.equal(
    await gravarNeedCache({ env: ENV_SUPABASE, fetchImpl, chave: "x", resumo: "r" }),
    false,
  );
  const redeCaida = async () => { throw new Error("sem rede"); };
  assert.equal(await lerNeedCache({ env: ENV_SUPABASE, fetchImpl: redeCaida, chave: "x" }), null);
});

test("busca-ia: need_cache hit salta a IA; miss chama IA e grava", async () => {
  const falso = supabaseFalso();
  let chamadasIa = 0;
  const fetchImpl = async (url, opcoes) => {
    if (url.includes("projeto.exemplo")) return falso.fetchImpl(url, opcoes);
    chamadasIa += 1;
    return Response.json({
      choices: [{ message: { content: '{"resumo":"Resumo da IA.","sugestoes":["Perto de mim"]}' } }],
    });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const env = { ...ENV_SUPABASE, OPENROUTER_API_KEY: "chave-ia" };
  const corpo = { pergunta: "arroz mais barato", candidatos: CANDIDATOS };

  const r1 = await handler(pedido(corpo), env);
  const c1 = await r1.json();
  assert.equal(c1.fonte, "ia");
  assert.equal(chamadasIa, 1);
  assert.equal(falso.linhas.size, 1); // gravou no need_cache

  // Mesma necessidade dita com sinónimos: vem do need_cache, sem IA.
  const r2 = await handler(pedido({ ...corpo, pergunta: "arroz mais barato por favor" }), env);
  const c2 = await r2.json();
  assert.equal(c2.fonte, "need_cache");
  assert.equal(c2.resumo, "Resumo da IA.");
  assert.equal(chamadasIa, 1); // IA não foi chamada outra vez
  assert.ok(!JSON.stringify(c2).includes("service-role-secreta"));
  assert.ok(!JSON.stringify(c2).includes("chave-ia"));
});

test("busca-ia: resumo local (sem IA) não entra no need_cache", async () => {
  const falso = supabaseFalso();
  const handler = criarHandler({ fetchImpl: falso.fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido({ pergunta: "arroz mais barato", candidatos: CANDIDATOS }),
    { ...ENV_SUPABASE }, // sem chave de IA
  );
  const corpo = await r.json();
  assert.equal(corpo.fonte, "local");
  assert.equal(falso.linhas.size, 0);
});

test("busca-ia: Supabase em baixo não bloqueia a resposta", async () => {
  const fetchImpl = async (url) => {
    if (url.includes("projeto.exemplo")) return new Response("{}", { status: 503 });
    return Response.json({
      choices: [{ message: { content: '{"resumo":"Mesmo assim responde.","sugestoes":[]}' } }],
    });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido({ pergunta: "arroz", candidatos: CANDIDATOS }),
    { ...ENV_SUPABASE, OPENROUTER_API_KEY: "chave-ia" },
  );
  assert.equal(r.status, 200);
  assert.equal((await r.json()).resumo, "Mesmo assim responde.");
});

test("saude: needCache reportado sem expor a chave", async () => {
  const handler = criarHandler({
    fetchImpl: async () => { throw new Error("sem rede"); },
    cache: null,
    log: () => {},
  });
  const r = await handler(
    new Request("https://worker.exemplo/api/saude", { headers: { "cf-connecting-ip": "1.2.3.4" } }),
    ENV_SUPABASE,
  );
  const corpo = await r.json();
  assert.equal(corpo.configurado.needCache, true);
  assert.ok(!JSON.stringify(corpo).includes("service-role"));
});
