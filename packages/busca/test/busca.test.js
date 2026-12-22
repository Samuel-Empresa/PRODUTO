import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizarTexto,
  parseNumeroPT,
  extrairIntencao,
  distanciaKm,
  classificarResultados,
  resumoLocal,
  formatarKz,
} from "../src/index.js";

test("normalizarTexto tira acentos e baixa caixa", () => {
  assert.equal(normalizarTexto("  Açúcar   MÁXIMO "), "acucar maximo");
});

test("parseNumeroPT: formatos angolanos", () => {
  assert.equal(parseNumeroPT("750"), 750);
  assert.equal(parseNumeroPT("1.500"), 1500);
  assert.equal(parseNumeroPT("12.500.000"), 12_500_000);
  assert.equal(parseNumeroPT("1,5"), 1.5);
  assert.equal(parseNumeroPT("15 mil"), 15_000);
  assert.equal(parseNumeroPT("1,5 mil"), 1500);
  assert.equal(parseNumeroPT("2 milhões"), 2_000_000);
  assert.equal(parseNumeroPT("abc"), null);
  assert.equal(parseNumeroPT(""), null);
});

test("intenção: exemplo do produto — perto de mim + arroz a 750KZ", () => {
  const i = extrairIntencao("loja perto de mim que vende arroz a 750KZ?");
  assert.equal(i.querPerto, true);
  assert.equal(i.precoAlvoKz, 750);
  assert.equal(i.precoMaxKz, null); // preço de referência, não teto
  assert.deepEqual(i.termos, ["arroz"]);
  assert.equal(i.ordenacao, "distancia");
});

test("intenção: preço máximo explícito filtra", () => {
  for (const frase of [
    "arroz até 750KZ",
    "arroz ate 750 kz",
    "arroz no máximo 750 kwanzas",
    "arroz menos de 750KZ",
    "arroz que não passa de 750KZ",
  ]) {
    const i = extrairIntencao(frase);
    assert.equal(i.precoMaxKz, 750, frase);
    assert.equal(i.precoAlvoKz, null, frase);
  }
  assert.equal(extrairIntencao("telemóvel até 150 mil").precoMaxKz, 150_000);
  assert.equal(extrairIntencao("carro até 2 milhões de kwanzas").precoMaxKz, 2_000_000);
});

test("intenção: intervalo de preço", () => {
  const i = extrairIntencao("ténis entre 20 mil e 35 mil kz");
  assert.equal(i.precoMinKz, 20_000);
  assert.equal(i.precoMaxKz, 35_000);
  assert.deepEqual(i.termos, ["tenis"]);
});

test("intenção: mais barato (exemplo S20)", () => {
  const i = extrairIntencao("qual é o celular semelhante ao S20 mais barato?");
  assert.equal(i.querMaisBarato, true);
  assert.equal(i.ordenacao, "preco");
  assert.ok(i.termos.includes("celular"));
  assert.ok(i.termos.includes("s20"));
});

test("intenção: quantidade e unidade", () => {
  const a = extrairIntencao("quero 2 sacos de arroz");
  assert.equal(a.quantidade, 2);
  assert.equal(a.unidade, "saco"); // unidade canónica singular
  assert.deepEqual(a.termos, ["arroz"]);

  const b = extrairIntencao("5 kg de açúcar até 6 mil");
  assert.equal(b.quantidade, 5);
  assert.equal(b.unidade, "kg");
  assert.equal(b.precoMaxKz, 6000);

  const c = extrairIntencao("preciso de 3");
  assert.equal(c.quantidade, 3);
});

test("intenção: distância máxima e stock", () => {
  const i = extrairIntencao("farmácia num raio de 2 km com stock");
  assert.equal(i.distanciaMaxKm, 2);
  assert.equal(i.comStock, true);
});

test("intenção: pergunta vazia não rebenta", () => {
  const i = extrairIntencao("");
  assert.deepEqual(i.termos, []);
  assert.equal(i.precoMaxKz, null);
  assert.equal(i.ordenacao, "relevancia");
});

test("distanciaKm: Luanda centro → Kilamba Kiaxi ≈ 12 km", () => {
  const d = distanciaKm({ lat: -8.8383, lng: 13.2344 }, { lat: -8.944, lng: 13.28 });
  assert.ok(d > 10 && d < 15, `d=${d}`);
  assert.equal(distanciaKm({ lat: 999, lng: 0 }, { lat: 0, lng: 0 }), null);
  assert.equal(distanciaKm(null, { lat: 0, lng: 0 }), null);
});

const CANDIDATOS = [
  { id: "a", nome: "Arroz branco 5kg", negocio: "Loja Kikolo", preco_kz: 700, distancia_km: 4.5, stock: 12 },
  { id: "b", nome: "Arroz branco 5kg", negocio: "Loja do Bairro", preco_kz: 780, distancia_km: 0.4, stock: 3 },
  { id: "c", nome: "Arroz especial 5kg", negocio: "Supermercado Luanda", preco_kz: 950, distancia_km: 1.2, stock: 20 },
  { id: "d", nome: "Arroz branco 5kg", negocio: "Loja Sem Stock", preco_kz: 650, distancia_km: 0.2, stock: 0 },
];

test("ranking: 'mais barato' põe preço à frente, sem stock não ganha", () => {
  const r = classificarResultados(CANDIDATOS, extrairIntencao("arroz mais barato"));
  assert.equal(r[0].id, "a"); // 700 com stock vence 650 sem stock
  assert.ok(r.at(-1).id === "d" || r.findIndex((x) => x.id === "d") > 0);
  assert.ok(r[0].motivos.some((m) => m.includes("mais barato")));
});

test("ranking: 'perto de mim' põe distância à frente", () => {
  const r = classificarResultados(CANDIDATOS, extrairIntencao("arroz perto de mim"));
  // b está a 0,4 km com stock; d está mais perto mas sem stock.
  assert.equal(r[0].id, "b");
  assert.ok(r[0].motivos.some((m) => m.includes("km de ti") || m.includes("m de ti")));
});

test("ranking: preço máximo exclui quem passa do teto", () => {
  const r = classificarResultados(CANDIDATOS, extrairIntencao("arroz até 800KZ"));
  assert.ok(r.every((x) => x.precoKz <= 800));
  assert.ok(!r.some((x) => x.id === "c"));
});

test("ranking: preço-alvo prefere perto dos 750KZ sem excluir 780", () => {
  const r = classificarResultados(CANDIDATOS, extrairIntencao("arroz a 750KZ"));
  assert.ok(r.some((x) => x.id === "b")); // 780 continua visível
  const posB = r.findIndex((x) => x.id === "b");
  const posC = r.findIndex((x) => x.id === "c");
  assert.ok(posB < posC);
});

test("ranking: quantidade maior que o stock penaliza e avisa", () => {
  const r = classificarResultados(CANDIDATOS, extrairIntencao("quero 10 sacos de arroz"));
  const b = r.find((x) => x.id === "b");
  assert.ok(b.motivos.some((m) => m.includes("só tem 3")));
  assert.equal(r[0].id, "a"); // 12 em stock, preço baixo
});

test("ranking: distância calculada de lat/lng com localização do utilizador", () => {
  const r = classificarResultados(
    [
      { id: "perto", nome: "Arroz", preco_kz: 800, lat: -8.945, lng: 13.281, stock: 5 },
      { id: "longe", nome: "Arroz", preco_kz: 800, lat: -8.8383, lng: 13.2344, stock: 5 },
    ],
    extrairIntencao("arroz perto de mim"),
    { localizacao: { lat: -8.944, lng: 13.28 } },
  );
  assert.equal(r[0].id, "perto");
  assert.ok(r[0].distanciaKm < 0.5);
});

test("ranking: campos alternativos (name/price/units_available/metadata)", () => {
  const r = classificarResultados(
    [
      { id: 1, name: "Arroz", price: "750", units_available: 4 },
      { id: 2, metadata: { nome: "Arroz", preco_kz: 900, stock: 9 } },
    ],
    extrairIntencao("arroz mais barato"),
  );
  assert.equal(r[0].id, "1");
  assert.equal(r[0].precoKz, 750);
});

test("ranking: limite e lista vazia", () => {
  assert.deepEqual(classificarResultados([], extrairIntencao("arroz")), []);
  assert.equal(
    classificarResultados(CANDIDATOS, extrairIntencao("arroz"), { limite: 2 }).length,
    2,
  );
});

test("resumoLocal: com e sem resultados", () => {
  const intencao = extrairIntencao("arroz perto de mim");
  const r = classificarResultados(CANDIDATOS, intencao);
  const { resumo, sugestoes } = resumoLocal(intencao, r);
  assert.match(resumo, /Encontrei 4 resultados/);
  assert.match(resumo, /650 KZ|700 KZ/);
  assert.ok(sugestoes.length >= 1);

  const vazio = resumoLocal(extrairIntencao("arroz até 100KZ"), []);
  assert.match(vazio.resumo, /Não encontrei/);
  assert.match(vazio.resumo, /100 KZ/);
});

test("formatarKz", () => {
  assert.equal(formatarKz(750), "750 KZ");
  assert.equal(formatarKz(15000), "15.000 KZ");
  assert.equal(formatarKz(null), null);
});
