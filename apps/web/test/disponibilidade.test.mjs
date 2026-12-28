import { test } from "node:test";
import assert from "node:assert/strict";
import {
  esgotadosParaOFim, estadoStock, estaEsgotado, rotuloStock,
} from "../src/lib/disponibilidade.ts";
import { Buscador, extrairIntencao } from "../src/lib/busca.ts";
import { candidatosParaWorker } from "../src/lib/assistente.ts";

// Stock do dono na web pública: esgotado (0) tem selo e vai para o
// fim; sem stock registado não se afirma nada; serviço não tem selo.

test("disponibilidade: stock 0 esgotado, >0 em stock, sem número no rótulo", () => {
  assert.equal(estadoStock({ tipo: "produto", stock: 0 }), "esgotado");
  assert.equal(estadoStock({ tipo: "produto", stock: 40 }), "em-stock");
  assert.equal(rotuloStock({ tipo: "produto", stock: 0 }), "Esgotado");
  assert.equal(rotuloStock({ tipo: "produto", stock: 40 }), "Em stock");
  assert.ok(!rotuloStock({ tipo: "produto", stock: 40 }).includes("40"));
});

test("disponibilidade: sem stock registado ou serviço não há selo", () => {
  assert.equal(estadoStock({ tipo: "produto", stock: null }), null);
  assert.equal(estadoStock({ tipo: "produto" }), null);
  assert.equal(estadoStock({ tipo: "produto", stock: -1 }), null);
  assert.equal(estadoStock({ tipo: "produto", stock: NaN }), null);
  assert.equal(estadoStock({ tipo: "servico", stock: 0 }), null);
  assert.equal(estaEsgotado({ tipo: "servico", stock: 0 }), false);
});

test("disponibilidade: esgotados para o fim, ordem dos outros intacta", () => {
  const r = (nome, stock) => ({ produto: { nome, tipo: "produto", stock } });
  const ordenado = esgotadosParaOFim([r("a", 0), r("b", 5), r("c", null), r("d", 0)]);
  assert.deepEqual(ordenado.map((x) => x.produto.nome), ["b", "c", "a", "d"]);
  // Todos esgotados: continuam visíveis, na mesma ordem.
  assert.deepEqual(
    esgotadosParaOFim([r("a", 0), r("b", 0)]).map((x) => x.produto.nome),
    ["a", "b"],
  );
});

const negocio = (id, nome, produtos) => ({
  id, slug: id, nome, categoria: "Alimentar", cidade: "Luanda",
  bairro: "Sapú", tags: [], produtos, whatsapp: "244900000001",
});
const arroz = (id, precoKz, stock) => ({
  id, nome: "Arroz branco 1 kg", tipo: "produto", precoKz, stock, tags: ["arroz"],
});

test("busca: 'mais barato' não é ganho pelo esgotado", () => {
  const buscador = new Buscador([
    negocio("barata-esgotada", "Loja Barata", [arroz("a1", 650, 0)]),
    negocio("com-stock", "Loja Com Stock", [arroz("a2", 750, 10)]),
    negocio("sem-registo", "Loja Sem Registo", [arroz("a3", 700, null)]),
  ]);
  const r = buscador.buscar(extrairIntencao("arroz mais barato")).resultados;
  assert.equal(r[0].negocio.id, "sem-registo"); // 700, stock desconhecido
  assert.equal(r[1].negocio.id, "com-stock");
  assert.equal(r.at(-1).negocio.id, "barata-esgotada"); // visível, mas no fim
});

test("busca: pedir 'com stock' exclui o esgotado conhecido", () => {
  const buscador = new Buscador([
    negocio("esgotada", "Loja Esgotada", [arroz("a1", 650, 0)]),
    negocio("com-stock", "Loja Com Stock", [arroz("a2", 750, 10)]),
  ]);
  const r = buscador.buscar(extrairIntencao("arroz com stock")).resultados;
  assert.deepEqual(r.map((x) => x.negocio.id), ["com-stock"]);
});

test("assistente: stock vai para o Worker (ele já o usa no ranking)", () => {
  const resultados = [{
    negocio: negocio("loja", "Loja", []),
    produto: arroz("a1", 650, 0),
    distanciaKm: null,
  }];
  assert.equal(candidatosParaWorker(resultados)[0].stock, 0);

});
