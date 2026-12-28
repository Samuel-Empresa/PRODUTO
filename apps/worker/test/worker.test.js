import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { criarHandler } from "../src/index.js";
import { interpretarRespostaIA, interpretarRespostaVisao, provedoresConfigurados, provedoresVisao } from "../src/provedores.js";
import { criarLimitador, origensPermitidas } from "../src/seguranca.js";
import { limparEstadoGestor } from "../src/gestor-provedores.js";

// Cooldown/contagem do gestor são estado do isolate: limpar entre testes.
beforeEach(() => limparEstadoGestor());

const CANDIDATOS = [
  { id: "a", nome: "Arroz branco 5kg", negocio: "Loja Kikolo", preco_kz: 700, distancia_km: 4.5, stock: 12, nif: "123456789", whatsapp: "+244900000000" },
  { id: "b", nome: "Arroz branco 5kg", negocio: "Loja do Bairro", preco_kz: 780, distancia_km: 0.4, stock: 3 },
];

function pedido(rota, { metodo = "POST", corpo, origem, ip = "1.2.3.4" } = {}) {
  return new Request(`https://worker.exemplo${rota}`, {
    method: metodo,
    headers: {
      ...(corpo !== undefined ? { "content-type": "application/json" } : {}),
      ...(origem ? { origin: origem } : {}),
      "cf-connecting-ip": ip,
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
}

function cacheFalso() {
  const mapa = new Map();
  return {
    mapa,
    async match(chave) {
      const v = mapa.get(chave.url);
      return v ? new Response(v) : undefined;
    },
    async put(chave, resposta) {
      mapa.set(chave.url, await resposta.text());
    },
  };
}

const semRede = async () => {
  throw new Error("rede não devia ser chamada");
};

test("GET /api/saude: estado sem expor chaves", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  const r = await handler(pedido("/api/saude", { metodo: "GET" }), {
    OPENROUTER_API_KEY: "segredo-que-nao-pode-aparecer",
  });
  assert.equal(r.status, 200);
  const corpo = await r.json();
  assert.equal(corpo.ok, true);
  assert.equal(corpo.configurado.openrouter, true);
  assert.equal(corpo.configurado.groq, false);
  assert.ok(!JSON.stringify(corpo).includes("segredo"));
});

test("busca-ia sem chaves: ranking + resumo local, sem rede", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz perto de mim a 750KZ", candidatos: CANDIDATOS } }),
    {},
  );
  assert.equal(r.status, 200);
  const corpo = await r.json();
  assert.equal(corpo.fonte, "local");
  assert.equal(corpo.intencao.querPerto, true);
  assert.equal(corpo.intencao.precoAlvoKz, 750);
  assert.equal(corpo.resultados[0].id, "b"); // mais perto
  assert.match(corpo.resumo, /Encontrei 2 resultados/);
  // Dados sensíveis do candidato não são ecoados.
  assert.ok(!JSON.stringify(corpo).includes("123456789"));
  assert.ok(!JSON.stringify(corpo).includes("whatsapp"));
});

test("busca-ia: gestor Groq(429) -> OpenRouter(responde)", async () => {
  const chamadas = [];
  const fetchImpl = async (url, opcoes) => {
    chamadas.push(url);
    if (url.includes("groq")) return new Response("{}", { status: 429 });
    assert.equal(opcoes.headers.authorization, "Bearer chave-or");
    // O prompt não leva NIF nem WhatsApp.
    assert.ok(!opcoes.body.includes("123456789"));
    return Response.json({
      choices: [{ message: { content: '{"resumo":"A Loja do Bairro está perto.","sugestoes":["Só o mais barato"]}' } }],
    });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz perto de mim", candidatos: CANDIDATOS } }),
    { OPENROUTER_API_KEY: "chave-or", GROQ_API_KEY: "chave-groq" },
  );
  const corpo = await r.json();
  assert.equal(corpo.fonte, "ia");
  assert.equal(corpo.provedor, "openrouter");
  assert.equal(corpo.resumo, "A Loja do Bairro está perto.");
  assert.deepEqual(corpo.sugestoes, ["Só o mais barato"]);
  assert.equal(chamadas.length, 2);
  assert.ok(!JSON.stringify(corpo).includes("chave-"));
});

test("busca-ia: todos os provedores em baixo -> resumo local (200, não erro)", async () => {
  const handler = criarHandler({
    fetchImpl: async () => new Response("{}", { status: 500 }),
    cache: null,
    log: () => {},
  });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz mais barato", candidatos: CANDIDATOS } }),
    { OPENROUTER_API_KEY: "x", GROQ_API_KEY: "y" },
  );
  assert.equal(r.status, 200);
  const corpo = await r.json();
  assert.equal(corpo.fonte, "local");
  assert.equal(corpo.resultados[0].id, "a");
});

test("busca-ia: sem candidatos não chama a IA", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz até 100KZ", candidatos: [] } }),
    { OPENROUTER_API_KEY: "x" },
  );
  const corpo = await r.json();
  assert.equal(corpo.fonte, "local");
  assert.match(corpo.resumo, /Não encontrei/);
});

test("busca-ia: cache serve a segunda resposta igual", async () => {
  let chamadas = 0;
  const fetchImpl = async () => {
    chamadas += 1;
    return Response.json({ choices: [{ message: { content: '{"resumo":"ok","sugestoes":[]}' } }] });
  };
  const handler = criarHandler({ fetchImpl, cache: cacheFalso(), log: () => {} });
  const env = { OPENROUTER_API_KEY: "x" };
  const corpoPedido = { pergunta: "arroz", candidatos: CANDIDATOS };
  const r1 = await handler(pedido("/api/busca-ia", { corpo: corpoPedido }), env);
  const r2 = await handler(pedido("/api/busca-ia", { corpo: corpoPedido }), env);
  assert.equal(r1.headers.get("x-cache"), "MISS");
  assert.equal(r2.headers.get("x-cache"), "HIT");
  assert.equal(chamadas, 1);
});

test("validação: pergunta em falta / longa / candidatos a mais", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  let r = await handler(pedido("/api/busca-ia", { corpo: { candidatos: [] } }), {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro.mensagem, /procurar/);

  r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "a".repeat(301), candidatos: [] } }),
    {},
  );
  assert.equal(r.status, 400);

  r = await handler(
    pedido("/api/busca-ia", {
      corpo: { pergunta: "arroz", candidatos: Array.from({ length: 51 }, () => ({ nome: "x" })) },
    }),
    {},
  );
  assert.equal(r.status, 400);
});

test("CORS: origem fora da lista é recusada; da lista passa com cabeçalhos", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  const env = { ALLOWED_ORIGINS: "https://catalogo.exemplo" };
  let r = await handler(pedido("/api/saude", { metodo: "GET", origem: "https://mau.exemplo" }), env);
  assert.equal(r.status, 403);

  r = await handler(pedido("/api/saude", { metodo: "GET", origem: "https://catalogo.exemplo" }), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://catalogo.exemplo");

  r = await handler(pedido("/api/busca-ia", { metodo: "OPTIONS", origem: "https://catalogo.exemplo" }), env);
  assert.equal(r.status, 204);
});

test("rate limit por IP devolve 429 em português com Retry-After", async () => {
  const handler = criarHandler({
    fetchImpl: semRede,
    cache: null,
    log: () => {},
    limitador: criarLimitador({ limitePorMinuto: 2 }),
  });
  await handler(pedido("/api/saude", { metodo: "GET" }), {});
  await handler(pedido("/api/saude", { metodo: "GET" }), {});
  const r = await handler(pedido("/api/saude", { metodo: "GET" }), {});
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("retry-after")) >= 1);
  assert.match((await r.json()).erro.mensagem, /demasiados pedidos/);
  // Outro IP não é afetado.
  const outro = await handler(pedido("/api/saude", { metodo: "GET", ip: "5.6.7.8" }), {});
  assert.equal(outro.status, 200);
});

test("vetorial: proxy Upstash por texto, sem devolver vetores nem token", async () => {
  const fetchImpl = async (url, opcoes) => {
    assert.equal(url, "https://idx.exemplo/query-data");
    assert.equal(opcoes.headers.authorization, "Bearer token-secreto");
    const corpo = JSON.parse(opcoes.body);
    assert.equal(corpo.data, "arroz barato");
    assert.equal(corpo.topK, 5);
    return Response.json({
      result: [{ id: "p1", score: 0.91, metadata: { nome: "Arroz" }, data: "arroz 5kg", vector: [0.1, 0.2] }],
    });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/vetorial", { corpo: { texto: "arroz barato", topK: 5 } }),
    { UPSTASH_VECTOR_REST_URL: "https://idx.exemplo/", UPSTASH_VECTOR_REST_TOKEN: "token-secreto" },
  );
  assert.equal(r.status, 200);
  const corpo = await r.json();
  assert.equal(corpo.resultados[0].id, "p1");
  assert.equal(corpo.resultados[0].vector, undefined);
  assert.ok(!JSON.stringify(corpo).includes("token-secreto"));
});

test("vetorial: não configurado -> 503 simples; entrada inválida -> 400", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  let r = await handler(pedido("/api/vetorial", { corpo: { texto: "arroz" } }), {});
  assert.equal(r.status, 503);
  assert.match((await r.json()).erro.mensagem, /ainda não está ligada/);

  r = await handler(pedido("/api/vetorial", { corpo: {} }), {});
  assert.equal(r.status, 400);

  r = await handler(pedido("/api/vetorial", { corpo: { vetor: ["x"] } }), {});
  assert.equal(r.status, 400);
});

test("rotas e métodos desconhecidos", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  assert.equal((await handler(pedido("/nada", { metodo: "GET" }), {})).status, 404);
  assert.equal((await handler(pedido("/api/busca-ia", { metodo: "GET" }), {})).status, 405);
});

test("provedores: ordem e modelos por defeito atuais", () => {
  const padrao = provedoresConfigurados({
    OPENROUTER_API_KEY: "a", GROQ_API_KEY: "b", KAFOX_API_KEY: "c",
  });
  assert.deepEqual(padrao.map((p) => p.nome), ["groq", "kafox", "openrouter"]);
  assert.equal(padrao[1].modelo, "kafox-free");

  const comModelo = provedoresConfigurados({
    KAFOX_API_KEY: "c", KAFOX_MODEL: "modelo-x",
  });
  assert.equal(comModelo[0].url, "https://api.kafox.dev/v1/chat/completions");
  assert.equal(comModelo[0].modelo, "modelo-x");
});

test("interpretarRespostaIA: JSON, bloco de código e texto livre", () => {
  assert.deepEqual(interpretarRespostaIA('{"resumo":"r","sugestoes":["s"]}'), {
    resumo: "r",
    sugestoes: ["s"],
  });
  assert.equal(interpretarRespostaIA('```json\n{"resumo":"r2"}\n```').resumo, "r2");
  assert.equal(interpretarRespostaIA("texto livre").resumo, "texto livre");
});

test("origensPermitidas: defeito só dev local", () => {
  assert.deepEqual(origensPermitidas({}), [
    "http://localhost:4321",
    "http://127.0.0.1:4321",
  ]);
  assert.deepEqual(origensPermitidas({ ALLOWED_ORIGINS: "https://a.exemplo, https://b.exemplo" }), [
    "https://a.exemplo",
    "https://b.exemplo",
  ]);
});

test("foto-busca: identifica termo via visão (Groq primeiro), sem guardar foto", async () => {
  let corpoEnviado;
  const fetchImpl = async (url, opcoes) => {
    corpoEnviado = JSON.parse(opcoes.body);
    assert.match(url, /api\.groq\.com/);
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"termo":"arroz branco","descricao":"Saco de arroz"}' } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const imagem = "data:image/jpeg;base64," + Buffer.from("foto-falsa").toString("base64");
  const r = await handler(pedido("/api/foto-busca", { corpo: { imagem } }),
    { GROQ_API_KEY: "chave-teste" });
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.termo, "arroz branco");
  assert.equal(dados.provedor, "groq");
  // a imagem vai como image_url data URL para o modelo de visão
  const parte = corpoEnviado.messages[1].content.find((c) => c.type === "image_url");
  assert.equal(parte.image_url.url, imagem);
});

test("foto-busca: recusa formato errado e falha honesta sem provedor", async () => {
  const handler = criarHandler({ fetchImpl: semRede, cache: null, log: () => {} });
  const mau = await handler(pedido("/api/foto-busca", { corpo: { imagem: "data:image/gif;base64,AAAA" } }),
    { GROQ_API_KEY: "chave-teste" });
  assert.equal(mau.status, 400);
  const semChave = await handler(pedido("/api/foto-busca",
    { corpo: { imagem: "data:image/png;base64,iVBORw0KGgo=" } }), {});
  assert.equal(semChave.status, 502);
  assert.match((await semChave.json()).erro.mensagem, /Escreve ou fala/);
});

test("provedoresVisao: ordem Groq -> Kafox -> OpenRouter, modelos free", () => {
  const lista = provedoresVisao({
    OPENROUTER_API_KEY: "a", GROQ_API_KEY: "b", KAFOX_API_KEY: "c",
  });
  assert.deepEqual(lista.map((p) => p.nome), ["groq", "kafox", "openrouter"]);
  assert.equal(lista[0].modelo, "qwen/qwen3.8-27b");
  assert.match(lista[2].modelo, /:free$/);
});

test("interpretarRespostaVisao: JSON, bloco e lixo", () => {
  assert.equal(interpretarRespostaVisao('{"termo":"telemóvel"}').termo, "telemóvel");
  assert.equal(interpretarRespostaVisao('```json\n{"termo":"corte"}\n```').termo, "corte");
  assert.equal(interpretarRespostaVisao("Não consigo ver nada nesta imagem.").termo, "");
});

test("busca-ia: prompt pede formato estruturado e resumo inventado cai para local", async () => {
  let corpoEnviado;
  const fetchImpl = async (url, opcoes) => {
    corpoEnviado = JSON.parse(opcoes.body);
    return Response.json({
      choices: [{ message: { content: JSON.stringify({
        resumo: "Arroz por 100 Kz, liga +244 923 456 789 ou vê https://evil.example",
        sugestoes: ["x"],
      }) } }],
    });
  };
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz mais barato", candidatos: CANDIDATOS } }),
    { GROQ_API_KEY: "chave-teste" },
  );
  const corpo = await r.json();
  // preço inventado + telefone + link: IA rejeitada no servidor
  assert.equal(corpo.fonte, "local");
  assert.doesNotMatch(corpo.resumo, /evil|923/);
  // contrato de formato no prompt do sistema
  const sistema = corpoEnviado.messages[0].content;
  assert.match(sistema, /markdown limitado/);
  assert.match(sistema, /nunca escrevas links, telefones ou e-mails/);
});

test("busca-ia: resumo estruturado válido da IA é aceite", async () => {
  const fetchImpl = async () => Response.json({
    choices: [{ message: { content: JSON.stringify({
      resumo: "A mais barata é a **Loja Kikolo**.\n\n- **Arroz branco 5kg** — Loja Kikolo, 700 Kz",
      sugestoes: ["arroz perto de mim"],
    }) } }],
  });
  const handler = criarHandler({ fetchImpl, cache: null, log: () => {} });
  const r = await handler(
    pedido("/api/busca-ia", { corpo: { pergunta: "arroz mais barato", candidatos: CANDIDATOS } }),
    { GROQ_API_KEY: "chave-teste" },
  );
  const corpo = await r.json();
  assert.equal(corpo.fonte, "ia");
  assert.match(corpo.resumo, /\*\*Loja Kikolo\*\*/);
});
