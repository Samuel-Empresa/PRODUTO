import { test } from "node:test";
import assert from "node:assert/strict";
import { Buscador, extrairIntencao } from "../src/lib/busca.ts";
import { criarBuscaVoz, vozDisponivel } from "../src/lib/voz.ts";
import exemplo from "../src/data/catalogo-exemplo.json" with { type: "json" };

const negocios = exemplo.negocios.map((n) => ({ ...n, exemplo: true }));
const buscador = new Buscador(negocios);
const procurar = (consulta, posicao = null) =>
  buscador.buscar(extrairIntencao(consulta), posicao).resultados;

test("web busca: exemplos da documentação", () => {
  // "loja perto de mim que vende arroz a 750Kz" (sem posição: preço manda)
  const arroz = procurar("loja perto de mim que vende arroz a 750Kz");
  assert.ok(arroz.length >= 2);
  assert.ok(arroz.every((r) => r.produto.precoKz <= 750));
  assert.equal(arroz[0].produto.nome, "Arroz branco 1 kg");

  // "celular semelhante ao S20 mais barato" -> A14 primeiro, sem reparação
  const telemovel = procurar("qual é o celular semelhante ao S20 mais barato?");
  assert.match(telemovel[0].produto.nome, /A14/);
  assert.ok(!telemovel.some((r) => /ecrã/i.test(r.produto.nome)));

  assert.match(procurar("barbearia mais barata")[0].produto.nome, /criança/i);
  assert.match(procurar("pão")[0].produto.nome, /Pão/);
});

test("web busca: sinónimos PT-AO encontram o mesmo", () => {
  assert.match(procurar("fone mais barato")[0].produto.nome, /A14/);
  assert.match(procurar("cantina que vende arroz")[0].produto.nome, /Arroz/);
  assert.ok(procurar("mercearia arroz").length >= 1);
  assert.match(procurar("um kilo de arroz a 750Kz")[0].produto.nome, /Arroz branco 1 kg/);
  assert.match(procurar("ténis mais baratos")[0].produto.nome, /Sapatilhas/);
  // Preço por extenso (voz) e "150 mil" já não viram preço de 150.
  assert.equal(extrairIntencao("telemóvel até 150 mil").precoMaxKz, 150000);
  assert.equal(extrairIntencao("arroz a setecentos e cinquenta kwanzas").precoMaxKz, 750);
});

test("web busca: bairro filtra; perto ordena por distância", () => {
  const viana = procurar("barbearia em Viana");
  assert.ok(viana.length >= 1);
  assert.ok(viana.every((r) => r.negocio.bairro === "Viana"));

  const perto = procurar("arroz perto de mim", { latitude: -8.914, longitude: 13.312 });
  assert.equal(perto[0].negocio.bairro, "Sapú 2"); // posição junto à mercearia do Sapú
  assert.ok(perto[0].distanciaKm < 1);
});

test("web voz: sem suporte, estado curto", () => {
  assert.equal(vozDisponivel({}), false);
  const estados = [];
  const voz = criarBuscaVoz(
    { aoOuvir: () => {}, aoTerminar: () => {}, aoEstado: (m) => estados.push(m), aoMudarEscuta: () => {} },
    {},
  );
  assert.equal(voz.disponivel, false);
  assert.equal(voz.iniciar(), false);
  assert.equal(estados[0], "Voz não disponível neste browser.");
});

test("web voz: reconhecimento falso — interino mostra, final pesquisa, erro avisa", () => {
  const eventos = { ouvir: [], terminar: [], estado: [], escuta: [] };
  let instancia = null;
  class ReconhecimentoFalso {
    constructor() { instancia = this; }
    start() {}
  }
  const voz = criarBuscaVoz(
    {
      aoOuvir: (t) => eventos.ouvir.push(t),
      aoTerminar: (t) => eventos.terminar.push(t),
      aoEstado: (m) => eventos.estado.push(m),
      aoMudarEscuta: (a) => eventos.escuta.push(a),
    },
    { SpeechRecognition: ReconhecimentoFalso },
  );
  assert.equal(voz.disponivel, true);
  assert.equal(voz.iniciar(), true);
  assert.equal(instancia.lang, "pt-AO");
  assert.equal(instancia.maxAlternatives, 3);

  instancia.onresult({
    results: [{ isFinal: false, length: 1, 0: { transcript: "arroz perto", confidence: 0.5 } }],
  });
  assert.deepEqual(eventos.terminar, []); // interino não pesquisa

  instancia.onresult({
    results: [{ isFinal: true, length: 1, 0: { transcript: "arroz perto de mim a 750 kz", confidence: 0.9 } }],
  });
  assert.deepEqual(eventos.terminar, ["arroz perto de mim a 750 kz"]);

  instancia.onerror({ error: "not-allowed" });
  assert.match(eventos.estado.at(-1), /microfone/i);
  instancia.onend();
  assert.equal(voz.aOuvir, false);
});
