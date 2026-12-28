import { test } from "node:test";
import assert from "node:assert/strict";
import { idNegocioReal, registarEventoNegocio } from "../src/lib/metricas.ts";

const UUID = "123e4567-e89b-12d3-a456-426614174000";
test("metricas: só ids reais (UUID) geram eventos", () => {
  assert.equal(idNegocioReal(UUID), true);
  assert.equal(idNegocioReal("mercado-exemplo-sapu"), false);
  assert.equal(idNegocioReal(""), false);
  assert.equal(idNegocioReal(null), false);
});

test("metricas: envia só {business_id, tipo}, sem dados pessoais", async () => {
  const pedidos = [];
  const ok = await registarEventoNegocio(UUID, "whatsapp", {
    url: "https://exemplo.supabase.co", anonKey: "chave-publica-teste",
    fetchImpl: async (url, init) => { pedidos.push({ url, init }); return { ok: true }; },
  });
  assert.equal(ok, true);
  assert.equal(pedidos.length, 1);
  assert.match(pedidos[0].url, /\/rest\/v1\/business_events$/);
  assert.equal(pedidos[0].init.keepalive, true);
  assert.deepEqual(JSON.parse(pedidos[0].init.body),
    { business_id: UUID, tipo: "whatsapp" });
});

test("metricas: sem configuração, id fictício ou rede em baixo -> silêncio", async () => {
  let chamou = false;
  const fetchImpl = async () => { chamou = true; throw new Error("rede"); };
  // Sem variáveis nem opções: não faz nada.
  assert.equal(await registarEventoNegocio(UUID, "whatsapp", { fetchImpl }), false);
  assert.equal(chamou, false);
  // Negócio fictício de exemplo: nunca regista.
  assert.equal(await registarEventoNegocio("exemplo-1", "whatsapp", {
    url: "https://exemplo.supabase.co", anonKey: "x", fetchImpl,
  }), false);
  assert.equal(chamou, false);
  // Falha de rede: false, sem lançar (nunca bloqueia o clique).
  assert.equal(await registarEventoNegocio(UUID, "whatsapp", {
    url: "https://exemplo.supabase.co", anonKey: "x", fetchImpl,
  }), false);
  assert.equal(chamou, true);
});

test("metricas: visualização conta uma vez por negócio na página", async () => {
  let pedidos = 0;
  const opcoes = {
    url: "https://exemplo.supabase.co", anonKey: "x",
    fetchImpl: async () => { pedidos += 1; return { ok: true }; },
  };
  assert.equal(await registarEventoNegocio(UUID, "visualizacao", opcoes), true);
  assert.equal(await registarEventoNegocio(UUID, "visualizacao", opcoes), false);
  assert.equal(pedidos, 1);
  // Clique WhatsApp continua a contar por clique.
  assert.equal(await registarEventoNegocio(UUID, "whatsapp", opcoes), true);
  assert.equal(pedidos, 2);
});

