import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizarTermo,
  expandirTermos,
  formaBase,
  termoCorresponde,
  tokensBase,
  extrairIntencao,
  parseNumeroFalado,
  classificarResultados,
  limparTranscricao,
  escolherMelhorTranscricao,
  extrairTranscricaoEvento,
  vozSuportada,
  mensagemErroVoz,
} from "../src/index.js";

// --- Sinónimos PT-AO -------------------------------------------------------

test("sinónimos: canónico PT-AO (fone/celular, kilo/quilo, kz, candongueiro)", () => {
  assert.equal(canonicalizarTermo("celular"), "telemovel");
  assert.equal(canonicalizarTermo("fone"), "telemovel");
  assert.equal(canonicalizarTermo("telefone"), "telemovel");
  assert.equal(canonicalizarTermo("telemoveis"), "telemovel");
  assert.equal(canonicalizarTermo("kilo"), "kg");
  assert.equal(canonicalizarTermo("quilo"), "kg");
  assert.equal(canonicalizarTermo("kz"), "kwanza");
  assert.equal(canonicalizarTermo("candongueiro"), "taxi");
  assert.equal(canonicalizarTermo("kupapata"), "taxi");
  assert.equal(canonicalizarTermo("cantina"), "loja");
  assert.equal(canonicalizarTermo("mercearia"), "loja");
  assert.equal(canonicalizarTermo("barbeiro"), "barbearia");
  assert.equal(canonicalizarTermo("tenis"), "sapatilhas");
  assert.equal(canonicalizarTermo("remedio"), "farmacia");
  assert.equal(canonicalizarTermo("arroz"), "arroz"); // sem grupo: ele próprio
});

test("sinónimos: expansão e correspondência sem fundir coisas distintas", () => {
  const expandidos = expandirTermos(["fone", "arroz"]);
  assert.ok(expandidos.includes("telemovel") && expandidos.includes("celular"));
  assert.ok(expandidos.includes("arroz"));
  assert.equal(formaBase("telemoveis"), "telemovel");
  assert.equal(formaBase("lojas"), "loja");
  // "fone" encontra produto chamado telemóvel; "cantina" encontra mercearia.
  assert.ok(termoCorresponde("fone", tokensBase("telemovel samsung galaxy")));
  assert.ok(termoCorresponde("cantina", tokensBase("mercearia exemplo do sapu")));
  assert.ok(termoCorresponde("candongueiro", tokensBase("taxi partilhado")));
  // Corte != barba: quem pede corte não recebe só barba desenhada.
  assert.ok(!termoCorresponde("corte", tokensBase("barba desenhada barbearia")));
  assert.ok(termoCorresponde("s20", tokensBase("galaxy s20fe usado"))); // modelo
});

test("intenção: sinónimos expandidos e bairro de Luanda", () => {
  const a = extrairIntencao("barbearia em Viana mais barata");
  assert.equal(a.bairro, "Viana");
  assert.deepEqual(a.termos, ["barbearia"]);
  assert.ok(a.termosExpandidos.includes("barbeiro"));

  const b = extrairIntencao("cantina no Cazenga com stock");
  assert.equal(b.bairro, "Cazenga");
  assert.equal(b.comStock, true);
  assert.ok(b.termosExpandidos.includes("mercearia"));

  const c = extrairIntencao("candongueiro para o Cazenga");
  assert.equal(c.bairro, "Cazenga");
  assert.equal(canonicalizarTermo(c.termos[0]), "taxi");

  assert.equal(extrairIntencao("arroz no Sapú 2").bairro, "Sapú 2");
  assert.equal(extrairIntencao("corte de cabelo").bairro, null);
});

test("intenção: semelhante com referência, stock e preço perguntado", () => {
  const i = extrairIntencao("celular semelhante ao S20 mais barato");
  assert.equal(i.querSemelhante, true);
  assert.equal(i.referencia, "s20");
  assert.equal(extrairIntencao("arroz ainda tem?").comStock, true);
  assert.equal(extrairIntencao("quanto custa o corte").querPreco, true);
});

// --- Voz: números falados e transcrição ------------------------------------

test("voz: números por extenso viram preço/quantidade", () => {
  assert.equal(parseNumeroFalado("setecentos e cinquenta"), 750);
  assert.equal(parseNumeroFalado("quinze mil"), 15_000);
  assert.equal(parseNumeroFalado("cento e cinquenta mil"), 150_000);
  assert.equal(parseNumeroFalado("dois milhoes"), 2_000_000);
  assert.equal(parseNumeroFalado("mil e quinhentos"), 1500);
  assert.equal(parseNumeroFalado("arroz"), null);

  const alvo = extrairIntencao("arroz a setecentos e cinquenta kwanzas");
  assert.equal(alvo.precoAlvoKz, 750);
  assert.deepEqual(alvo.termos, ["arroz"]);

  const teto = extrairIntencao("fone ate cento e cinquenta mil");
  assert.equal(teto.precoMaxKz, 150_000);
  assert.deepEqual(teto.termos, ["fone"]);

  const qtd = extrairIntencao("quero um kilo de arroz");
  assert.equal(qtd.quantidade, 1);
  assert.equal(qtd.unidade, "kg");
  assert.equal(extrairIntencao("meio quilo de acucar").quantidade, 0.5);
  assert.equal(extrairIntencao("dois sacos de arroz").quantidade, 2);
  // Quantidade pequena por extenso NÃO é preço.
  assert.equal(extrairIntencao("dois sacos de arroz").precoAlvoKz, null);
});

test("voz: limpar transcrição (modelos partidos, muletas, preço intacto)", () => {
  assert.equal(limparTranscricao("  celular semelhante ao s 20 mais barato? "),
    "celular semelhante ao s20 mais barato");
  assert.equal(limparTranscricao("olha, arroz a 750 kz"), "arroz a 750 kz");
  assert.equal(limparTranscricao("quero um a 14"), "quero um a14");
  assert.equal(limparTranscricao(""), "");
  assert.equal(limparTranscricao(null), "");
});

test("voz: melhor alternativa por confiança; sem confiança, a primeira", () => {
  const melhor = escolherMelhorTranscricao([
    { transcript: "arroz a 750", confidence: 0.4 },
    { transcript: "arroz a 750 kz", confidence: 0.9 },
  ]);
  assert.equal(melhor.texto, "arroz a 750 kz");
  assert.equal(escolherMelhorTranscricao([{ transcript: "pão" }, { transcript: "pau" }]).texto, "pão");
  assert.deepEqual(escolherMelhorTranscricao([]), { texto: "", confianca: null });
});

test("voz: evento interino não pesquisa; final pesquisa", () => {
  const interino = extrairTranscricaoEvento({
    results: [{ isFinal: false, length: 1, 0: { transcript: "arroz perto", confidence: 0.5 } }],
  });
  assert.equal(interino.devePesquisar, false);
  assert.equal(interino.textoInterino, "arroz perto");

  const final = extrairTranscricaoEvento({
    results: [
      { isFinal: true, length: 2,
        0: { transcript: "loja perto de mim que vende arroz a 750 kz", confidence: 0.92 },
        1: { transcript: "loja perto de mim que vende a rosa 750", confidence: 0.3 } },
    ],
  });
  assert.equal(final.devePesquisar, true);
  const intencao = extrairIntencao(final.texto);
  assert.equal(intencao.querPerto, true);
  assert.equal(intencao.precoAlvoKz, 750);
  assert.deepEqual(intencao.termos, ["arroz"]);

  assert.equal(extrairTranscricaoEvento(null).devePesquisar, false);
  assert.equal(extrairTranscricaoEvento({}).texto, "");
});

test("voz: suporte e erros com fallback para escrita", () => {
  assert.equal(vozSuportada({ webkitSpeechRecognition: function () {} }), true);
  assert.equal(vozSuportada({}), false);
  assert.equal(vozSuportada(null), false);
  for (const codigo of ["not-allowed", "no-speech", "network", "audio-capture", "xpto"]) {
    const erro = mensagemErroVoz(codigo);
    assert.equal(erro.fallbackTexto, true, codigo);
    assert.ok(erro.mensagem.length > 0 && erro.mensagem.length <= 45, codigo);
  }
});

// --- Ranking: consultas tiradas da documentação -----------------------------

const TELEMOVEIS = [
  { id: "s20", nome: "Samsung Galaxy S20 128 GB (usado)", negocio: "Telemóveis Ingombota", categoria: "Telemóveis", preco_kz: 165000, stock: 2, tags: "telemovel samsung s20" },
  { id: "a54", nome: "Samsung Galaxy A54 128 GB (novo)", negocio: "Telemóveis Ingombota", categoria: "Telemóveis", preco_kz: 245000, stock: 4, tags: "telemovel samsung a54 semelhante s20" },
  { id: "a14", nome: "Samsung Galaxy A14 64 GB (novo)", negocio: "Telemóveis Ingombota", categoria: "Telemóveis", preco_kz: 98000, stock: 8, tags: "telemovel samsung a14 semelhante s20" },
  { id: "s20fe", nome: "Samsung Galaxy S20 FE 128 GB (usado)", negocio: "Telemóveis Talatona", categoria: "Telemóveis", preco_kz: 145000, stock: 1, tags: "telemovel samsung s20fe semelhante s20" },
];

test("ranking doc: 'celular semelhante ao S20 mais barato' -> alternativa barata primeiro", () => {
  const r = classificarResultados(TELEMOVEIS, extrairIntencao("qual é o celular semelhante ao S20 mais barato?"));
  assert.equal(r[0].id, "a14");
  assert.ok(r[0].motivos.some((m) => m.includes("semelhante ao S20")));
  assert.ok(r.findIndex((x) => x.id === "a54") > r.findIndex((x) => x.id === "s20fe"));
});

test("ranking: semelhante sem 'mais barato' -> modelo exacto primeiro", () => {
  const r = classificarResultados(TELEMOVEIS, extrairIntencao("telemóvel semelhante ao S20"));
  assert.equal(r[0].id, "s20");
});

test("ranking doc: 'tenis nike' na faixa 2.500-3.500 KZ (ia_maps)", () => {
  const candidatos = [
    { id: "nike-kikolo", nome: "Ténis Nike corrida", negocio: "Loja Kikolo", preco_kz: 3000, stock: 5 },
    { id: "adidas", nome: "Ténis Adidas corrida", negocio: "Loja Kikolo", preco_kz: 2500, stock: 5 },
    { id: "nike-caro", nome: "Ténis Nike Air", negocio: "Supermercado Luanda", preco_kz: 5000, stock: 5 },
  ];
  const r = classificarResultados(candidatos, extrairIntencao("tenis nike entre 2500 e 3500 kz"));
  assert.ok(!r.some((x) => x.id === "nike-caro")); // fora da faixa
  assert.equal(r[0].id, "nike-kikolo"); // termos vencem o mais barato de outra marca
});

test("ranking doc: comparação de arroz a 750KZ (Kikolo 700 / mercado 750 / super 800)", () => {
  const candidatos = [
    { id: "kikolo", nome: "Arroz branco 1 kg", negocio: "Mercado Kikolo", preco_kz: 700, stock: 20 },
    { id: "mercado", nome: "Arroz branco 1 kg", negocio: "Mercado do Bairro", preco_kz: 750, stock: 20 },
    { id: "super", nome: "Arroz branco 1 kg", negocio: "Supermercado Luanda", preco_kz: 800, stock: 20 },
  ];
  const r = classificarResultados(candidatos, extrairIntencao("loja perto de mim que vende um kilo de arroz a 750KZ"));
  assert.equal(r.at(-1).id, "super");
  assert.ok(["kikolo", "mercado"].includes(r[0].id));
});

test("ranking: bairro pedido vence preço menor noutro bairro", () => {
  const candidatos = [
    { id: "viana", nome: "Corte de cabelo", negocio: "Barbearia de Viana", bairro: "Viana", preco_kz: 1500, stock: null },
    { id: "maianga", nome: "Corte de cabelo", negocio: "Barbearia da Maianga", bairro: "Maianga", preco_kz: 1000, stock: null },
  ];
  const r = classificarResultados(candidatos, extrairIntencao("barbearia em Viana mais barata"));
  assert.equal(r[0].id, "viana");
  assert.ok(r[0].motivos.some((m) => m.includes("em Viana")));
});

test("ranking: sinónimos encontram (fone->telemóvel, cantina->mercearia)", () => {
  const r1 = classificarResultados(TELEMOVEIS, extrairIntencao("fone mais barato"));
  assert.equal(r1[0].id, "a14");
  const lojas = [
    { id: "merc", nome: "Arroz branco 1 kg", negocio: "Mercearia do Sapú", bairro: "Sapú 2", preco_kz: 750, stock: 10 },
    { id: "barb", nome: "Corte de cabelo", negocio: "Barbearia de Viana", bairro: "Viana", preco_kz: 1500, stock: null },
  ];
  const r2 = classificarResultados(lojas, extrairIntencao("cantina que vende arroz"));
  assert.equal(r2[0].id, "merc");
});

test("ranking: stock pedido exclui sem stock; perto+preço máximo filtra e ordena", () => {
  const candidatos = [
    { id: "perto-caro", nome: "Arroz 1 kg", preco_kz: 900, distancia_km: 0.3, stock: 5 },
    { id: "perto-ok", nome: "Arroz 1 kg", preco_kz: 750, distancia_km: 0.8, stock: 5 },
    { id: "longe-barato", nome: "Arroz 1 kg", preco_kz: 650, distancia_km: 6, stock: 5 },
    { id: "sem-stock", nome: "Arroz 1 kg", preco_kz: 700, distancia_km: 0.2, stock: 0 },
  ];
  const comStock = classificarResultados(candidatos, extrairIntencao("arroz com stock"));
  assert.ok(!comStock.some((x) => x.id === "sem-stock"));

  const pertoTeto = classificarResultados(
    candidatos,
    extrairIntencao("arroz perto de mim até 800KZ"),
  );
  assert.ok(pertoTeto.every((x) => x.precoKz <= 800));
  assert.equal(pertoTeto[0].id, "perto-ok"); // perto dentro do teto, com stock
});

test("ranking: relevância vetorial alta ajuda, mas não vence 'mais barato'", () => {
  const candidatos = [
    { id: "relevante-caro", nome: "Arroz especial 1 kg", preco_kz: 1200, stock: 5, score: 0.95 },
    { id: "barato", nome: "Arroz branco 1 kg", preco_kz: 700, stock: 5, score: 0.82 },
  ];
  const generica = classificarResultados(candidatos, extrairIntencao("arroz"));
  assert.equal(generica[0].id, "barato"); // preço+termos; relevância não manda sozinha
  const barato = classificarResultados(candidatos, extrairIntencao("arroz mais barato"));
  assert.equal(barato[0].id, "barato");
});
