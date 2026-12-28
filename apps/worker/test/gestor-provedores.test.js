import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  configuracaoDefeito,
  cooldownRestanteMs,
  executarRota,
  inicioDiaLuanda,
  lerGestor,
  limparEstadoGestor,
  registarEventoUso,
  resolverProvedores,
} from "../src/gestor-provedores.js";

beforeEach(() => limparEstadoGestor());

const ENV = {
  GROQ_API_KEY: "chave-groq",
  KAFOX_API_KEY: "chave-kafox",
  OPENROUTER_API_KEY: "chave-or",
};

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function provedoresTeste(extra = {}) {
  return resolverProvedores(configuracaoDefeito(), ENV, "texto").map((p) => ({
    ...p,
    atrasoCorridaMs: 40,
    ...extra,
  }));
}

test("gestor: primeiro rápido = uma só chamada (sem desperdiçar créditos)", async () => {
  const chamadas = [];
  const eventos = [];
  const resultado = await executarRota({
    provedores: provedoresTeste(),
    prazoTotalMs: 2_000,
    aoEvento: (e) => eventos.push(e),
    executar: async (p) => {
      chamadas.push(p.nome);
      return { ok: true, estado: 200, valor: { texto: "ok", provedor: p.nome } };
    },
  });
  await esperar(80); // mesmo depois do atraso, ninguém mais entra
  assert.equal(resultado.provedor.nome, "groq");
  assert.deepEqual(chamadas, ["groq"]);
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].sucesso, true);
});

test("gestor: primeiro lento = segundo entra após o atraso e ganha", async () => {
  const chamadas = [];
  const eventos = [];
  const resultado = await executarRota({
    provedores: provedoresTeste(),
    prazoTotalMs: 2_000,
    aoEvento: (e) => eventos.push(e),
    executar: async (p, signal) => {
      chamadas.push(p.nome);
      if (p.nome === "groq") {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 500);
          signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
        });
        return { ok: false, erroTipo: "cancelado_apos_vitoria" };
      }
      return { ok: true, estado: 200, valor: { texto: "kafox", provedor: p.nome } };
    },
  });
  assert.equal(resultado.provedor.nome, "kafox");
  assert.deepEqual(chamadas, ["groq", "kafox"]); // openrouter nunca foi chamado
  const cancelado = eventos.find((e) => e.provedor === "groq");
  assert.equal(cancelado.erroTipo, "cancelado_apos_vitoria");
});

test("gestor: falha imediata antecipa o seguinte sem esperar o atraso", async () => {
  const inicio = Date.now();
  const resultado = await executarRota({
    provedores: provedoresTeste({ atrasoCorridaMs: 5_000 }),
    prazoTotalMs: 2_000,
    executar: async (p) =>
      p.nome === "groq"
        ? { ok: false, estado: 429 }
        : { ok: true, estado: 200, valor: { texto: "ok", provedor: p.nome } },
  });
  assert.equal(resultado.provedor.nome, "kafox");
  assert.ok(Date.now() - inicio < 1_000);
});

test("gestor: cooldown após 429 salta o provedor na chamada seguinte", async () => {
  const chamadas = [];
  const executar = async (p) => {
    chamadas.push(p.nome);
    return p.nome === "groq"
      ? { ok: false, estado: 429, retryAfterMs: 60_000 }
      : { ok: true, estado: 200, valor: { texto: "ok", provedor: p.nome } };
  };
  await executarRota({ provedores: provedoresTeste(), prazoTotalMs: 2_000, executar });
  assert.ok(cooldownRestanteMs("groq", "texto", Date.now()) > 0);
  chamadas.length = 0;
  const segundo = await executarRota({ provedores: provedoresTeste(), prazoTotalMs: 2_000, executar });
  assert.equal(segundo.provedor.nome, "kafox");
  assert.deepEqual(chamadas, ["kafox"]); // groq em cooldown nem é tentado
});

test("gestor: quota diária conhecida esgotada salta o provedor", async () => {
  const provedores = provedoresTeste().map((p) =>
    p.nome === "openrouter" ? { ...p, usoHoje: 50 } : p,
  );
  const chamadas = [];
  const resultado = await executarRota({
    provedores,
    prazoTotalMs: 2_000,
    executar: async (p) => {
      chamadas.push(p.nome);
      return { ok: false, estado: 500 };
    },
  });
  assert.equal(resultado, null);
  assert.deepEqual(chamadas.sort(), ["groq", "kafox"]); // openrouter (50/50) saltado
});

test("gestor: prazo total cancela e devolve null (reserva local)", async () => {
  const eventos = [];
  const resultado = await executarRota({
    provedores: provedoresTeste(),
    prazoTotalMs: 90,
    aoEvento: (e) => eventos.push(e),
    executar: async (p, signal) => {
      await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
      return { ok: false, erroTipo: "timeout" };
    },
  });
  assert.equal(resultado, null);
  assert.ok(eventos.some((e) => e.erroTipo === "timeout"));
});

test("gestor: resolver salta inativo, sem chave, slug desconhecido e futuro sem modelo", () => {
  const linhas = [
    ...configuracaoDefeito(),
    { slug: "desconhecido", funcao: "texto", prioridade: 1, ativo: true },
    { slug: "cerebras", funcao: "texto", prioridade: 2, ativo: true, modelo: "modelo-x" },
  ];
  // Cerebras ativo com modelo mas sem chave no env: saltado na mesma.
  assert.deepEqual(
    resolverProvedores(linhas, ENV, "texto").map((p) => p.nome),
    ["groq", "kafox", "openrouter"],
  );
  // Com chave + modelo passa a entrar, na prioridade configurada.
  const comCerebras = resolverProvedores(
    linhas,
    { ...ENV, CEREBRAS_API_KEY: "chave-cerebras" },
    "texto",
  );
  assert.deepEqual(comCerebras.map((p) => p.nome), ["cerebras", "groq", "kafox", "openrouter"]);
  // Inativo no registo sai da rota mesmo com chave.
  const semGroq = configuracaoDefeito().map((l) =>
    l.slug === "groq" && l.funcao === "texto" ? { ...l, ativo: false } : l,
  );
  assert.deepEqual(
    resolverProvedores(semGroq, ENV, "texto").map((p) => p.nome),
    ["kafox", "openrouter"],
  );
});

test("gestor: sem Supabase/migração usa defeitos; com registo lê ordem e uso", async () => {
  const semRede = async () => { throw new Error("sem rede"); };
  const defeito = await lerGestor({ env: {}, fetchImpl: semRede });
  assert.equal(defeito.fonte, "defeito");
  assert.deepEqual(
    resolverProvedores(defeito.linhas, ENV, "texto").map((p) => p.nome),
    ["groq", "kafox", "openrouter"],
  );

  limparEstadoGestor();
  const env = { SUPABASE_URL: "https://exemplo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-falsa" };
  const fetchImpl = async (url) => {
    if (url.includes("ai_providers")) {
      return Response.json([
        { slug: "openrouter", nome: "OpenRouter", funcao: "texto", modelo: null, prioridade: 1, ativo: true, timeout_ms: 9000, atraso_corrida_ms: 2000, quota_diaria: 50, variavel_chave: "OPENROUTER_API_KEY" },
        { slug: "groq", nome: "Groq", funcao: "texto", modelo: "modelo-do-painel", prioridade: 2, ativo: true, timeout_ms: 12000, atraso_corrida_ms: 3000, quota_diaria: null, variavel_chave: "GROQ_API_KEY" },
      ]);
    }
    if (url.includes("ai_provider_events")) {
      return Response.json([
        { provedor: "openrouter", funcao: "texto" },
        { provedor: "openrouter", funcao: "texto" },
      ]);
    }
    throw new Error(`url inesperada ${url}`);
  };
  const gestor = await lerGestor({ env, fetchImpl, forcar: true });
  assert.equal(gestor.fonte, "supabase");
  const rota = resolverProvedores(gestor.linhas, ENV, "texto", gestor.usoHoje);
  assert.deepEqual(rota.map((p) => p.nome), ["openrouter", "groq"]); // ordem do painel manda
  assert.equal(rota[0].usoHoje, 2);
  assert.equal(rota[0].timeoutMs, 9000);
  assert.equal(rota[1].modelo, "modelo-do-painel");
});

test("gestor: migração 0010 por aplicar (404) cai para defeitos sem partir", async () => {
  const env = { SUPABASE_URL: "https://exemplo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-falsa" };
  const gestor = await lerGestor({
    env,
    fetchImpl: async () => new Response("{}", { status: 404 }),
    forcar: true,
  });
  assert.equal(gestor.fonte, "defeito");
  assert.ok(gestor.linhas.length > 0);
});

test("gestor: evento de uso não leva pergunta, resposta nem chave", async () => {
  const env = { SUPABASE_URL: "https://exemplo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-falsa" };
  let corpo;
  const ok = await registarEventoUso({
    env,
    fetchImpl: async (url, opcoes) => {
      assert.match(url, /ai_provider_events/);
      corpo = JSON.parse(opcoes.body);
      return new Response(null, { status: 201 });
    },
    evento: { provedor: "groq", funcao: "texto", modelo: "qwen/qwen3.8-27b", sucesso: true, estadoHttp: 200, latenciaMs: 812 },
  });
  assert.equal(ok, true);
  assert.deepEqual(Object.keys(corpo).sort(), [
    "erro_tipo", "estado_http", "funcao", "latencia_ms", "modelo", "provedor", "sucesso",
  ]);
  assert.ok(!JSON.stringify(corpo).includes("service-falsa"));
});

test("gestor: início do dia de Luanda (UTC+1)", () => {
  // 2026-12-28T23:30:00Z = 2026-12-29 00:30 em Luanda.
  const inicio = inicioDiaLuanda(Date.parse("2026-12-28T23:30:00Z"));
  assert.equal(new Date(inicio).toISOString(), "2026-12-28T23:00:00.000Z");
});
