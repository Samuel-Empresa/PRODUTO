// Regra de Samuel (2026-12-28): sem frases explicativas coladas na UI.
// Só títulos, rótulos, botões e erros/estados curtos. Avisos honestos
// curtos (exemplo fictício, sem vídeos, ilustração, pendente) ficam.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const index = ler("src/pages/index.astro");
const registar = ler("src/pages/registar.astro");
const lista = ler("src/components/ListaNegocios.astro");
const render = ler("src/lib/render.ts");

test("textos curtos: sem frases explicativas nos ecrãs principais", () => {
  for (const proibido of [
    "Escreve como falas com uma pessoa",
    "Negócios locais de Luanda · nome temporário",
    "Os negócios encontrados ainda não publicaram vídeos",
    "Toca no marcador de um cartão",
    "Como falo com a loja?",
    "A pensar com o catálogo",
    "Fontes no catálogo",
  ]) assert.ok(!index.includes(proibido), proibido);
  for (const proibido of ["montra digital", "ver README", "nunca se aprova sozinho"])
    assert.ok(!registar.includes(proibido), proibido);
  assert.ok(!lista.includes("para demonstrar o MVP"));
  assert.ok(!render.includes("para demonstrar o MVP"));
  for (const pagina of [
    "src/pages/bairro/index.astro", "src/pages/bairro/[slug].astro",
    "src/pages/categoria/index.astro", "src/pages/categoria/[slug].astro",
  ]) assert.ok(!ler(pagina).includes('class="lead"'), pagina);
});

test("textos curtos: avisos honestos e condições reais ficam", () => {
  assert.match(index, /Dados de exemplo fictícios por agora\./);
  assert.match(index, /Ainda sem vídeos\./);
  assert.match(index, /A foto não fica guardada\./);
  assert.match(index, /Resumo do catálogo — a IA não respondeu agora\./);
  assert.match(lista, /Dados de exemplo fictícios\./);
  assert.match(render, /Negócio fictício de exemplo\./);
  assert.match(render, /Ilustração/);
  assert.match(registar, /Grátis\. Pendente de aprovação\./);
  assert.match(registar, /NIF \(opcional, nunca aparece publicamente\)/);
});
