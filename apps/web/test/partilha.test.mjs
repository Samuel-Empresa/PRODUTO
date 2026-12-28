import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dadosPartilha, linkWhatsAppPartilha, montarPartilha,
  tentarPartilhaNativa, textoPartilha, urlNegocio,
} from "../src/lib/partilha.ts";

const DADOS = {
  nome: "Mercado Exemplo", categoria: "Mercearia",
  bairro: "Sapú", slug: "mercado-exemplo-sapu",
};

test("partilha: texto simples com nome, categoria e bairro", () => {
  assert.equal(textoPartilha(DADOS),
    "Vê este negócio em Luanda: Mercado Exemplo — Mercearia no Sapú. " +
    "Produtos, preços em kwanzas e contacto no WhatsApp aqui:");
  // Sem bairro / sem categoria / só nome: frase continua certa.
  assert.match(textoPartilha({ ...DADOS, bairro: undefined }),
    /Mercado Exemplo — Mercearia\./);
  assert.match(textoPartilha({ ...DADOS, categoria: undefined }),
    /Mercado Exemplo, no Sapú\./);
  assert.match(textoPartilha({ nome: "Loja X", slug: "loja-x" }),
    /Luanda: Loja X\. Produtos/);
  // Espaços a mais e nome vazio não partem a frase.
  assert.match(textoPartilha({ nome: "  Loja   X. ", slug: "x" }), /: Loja X\./);
  assert.match(textoPartilha({ nome: "", slug: "x" }), /: Negócio local\./);
});

test("partilha: nunca leva telefone, NIF nem dados pessoais", () => {
  const negocio = {
    ...DADOS, whatsapp: "+244 923 000 000", telefone: "923000000",
    nif: "5001234567", endereco: "Rua Secreta 1", produtos: [],
  };
  const dados = dadosPartilha(negocio);
  assert.deepEqual(Object.keys(dados).sort(),
    ["bairro", "categoria", "nome", "slug"]);
  const partilha = montarPartilha(dados, "https://exemplo.pages.dev", "/");
  for (const proibido of ["923", "5001234567", "Rua Secreta"]) {
    assert.ok(!partilha.texto.includes(proibido), proibido);
    assert.ok(!decodeURIComponent(partilha.linkWhatsApp).includes(proibido), proibido);
  }
});

test("partilha: URL absoluta sem duplicar barras (origin+base+slug)", () => {
  assert.equal(urlNegocio("https://exemplo.pages.dev", "/", "loja-x"),
    "https://exemplo.pages.dev/negocio/loja-x/");
  assert.equal(urlNegocio("https://exemplo.pages.dev/", "/produto/", "/loja-x/"),
    "https://exemplo.pages.dev/produto/negocio/loja-x/");
  assert.equal(urlNegocio("https://exemplo.pages.dev", "produto", "loja-x"),
    "https://exemplo.pages.dev/produto/negocio/loja-x/");
  assert.equal(urlNegocio("https://exemplo.pages.dev", "//produto//", "loja x"),
    "https://exemplo.pages.dev/produto/negocio/loja%20x/");
  // Sem origin: caminho absoluto, também sem barras duplicadas.
  assert.equal(urlNegocio("", "/", "loja-x"), "/negocio/loja-x/");
});

test("partilha: link WhatsApp de partilha (wa.me sem número, texto+URL)", () => {
  const url = "https://exemplo.pages.dev/negocio/mercado-exemplo-sapu/";
  const link = linkWhatsAppPartilha(textoPartilha(DADOS), url);
  assert.ok(link.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(link.slice("https://wa.me/?text=".length)),
    `${textoPartilha(DADOS)}\n${url}`);
  // Sem URL (href inicial do build): só o texto, sem linha vazia.
  assert.equal(decodeURIComponent(
    linkWhatsAppPartilha("Olá", "").slice("https://wa.me/?text=".length)), "Olá");
});

test("partilha: montarPartilha junta título, texto, URL e WhatsApp", () => {
  const p = montarPartilha(DADOS, "https://exemplo.pages.dev", "/");
  assert.equal(p.titulo, "Mercado Exemplo");
  assert.equal(p.url, "https://exemplo.pages.dev/negocio/mercado-exemplo-sapu/");
  assert.ok(decodeURIComponent(p.linkWhatsApp).endsWith(`\n${p.url}`));
});

test("partilha: nativa quando existe; cancelado não mostra opções", async () => {
  const p = montarPartilha(DADOS, "https://exemplo.pages.dev", "/");
  let recebido;
  assert.equal(await tentarPartilhaNativa(p, {
    share: async (d) => { recebido = d; },
  }), "partilhado");
  assert.deepEqual(recebido, { title: p.titulo, text: p.texto, url: p.url });
  // Pessoa fechou a folha: cancelado (não é erro).
  assert.equal(await tentarPartilhaNativa(p, {
    share: async () => { throw Object.assign(new Error(), { name: "AbortError" }); },
  }), "cancelado");
  // Sem suporte ou outro erro: opções simples.
  assert.equal(await tentarPartilhaNativa(p, {}), "indisponivel");
  assert.equal(await tentarPartilhaNativa(p, undefined), "indisponivel");
  assert.equal(await tentarPartilhaNativa(p, {
    share: async () => { throw new Error("falhou"); },
  }), "indisponivel");
});
