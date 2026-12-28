import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  candidatosParaWorker,
  perguntarAssistente,
  precosMencionados,
  resumoLocalAssistente,
  validarRespostaWorker,
} from "../src/lib/assistente.ts";
import {
  normalizarConsultaAgregada,
  registarBuscaAgregada,
} from "../src/lib/registo-busca.ts";

const resultado = (negocioId, produtoId, nome, negocio, precoKz) => ({
  negocio: { id: negocioId, slug: negocioId, nome: negocio, categoria: "Alimentar", bairro: "Sapú 2", cidade: "Luanda", tags: [], produtos: [] },
  produto: { id: produtoId, nome, tipo: "produto", precoKz, tags: [] },
  distanciaKm: null,
});
const resultados = [
  resultado("n1", "p1", "Arroz branco 1 kg", "Mercado Exemplo", 750),
  resultado("n1", "p2", "Arroz 5 kg", "Mercado Exemplo", 3400),
];

test("assistente: candidatos sem WhatsApp/dados privados", () => {
  const candidatos = candidatosParaWorker(resultados);
  assert.equal(candidatos[0].id, "n1::p1");
  assert.deepEqual(Object.keys(candidatos[0]).sort(), [
    "categoria", "distancia_km", "id", "negocio", "nome", "preco_kz", "stock",
  ]);
});

test("assistente: resposta do Worker válida reordena resultados locais", () => {
  const validada = validarRespostaWorker(
    {
      ok: true,
      resultados: [{ id: "n1::p2" }, { id: "n1::p1" }],
      resumo: "Encontrei 2 opções, de 750 KZ a 3.400 KZ.",
      sugestoes: ["Mostrar só o mais barato"],
      fonte: "local",
    },
    "arroz a 750Kz",
    resultados,
  );
  assert.equal(validada.resultados[0].produto.nome, "Arroz 5 kg");
  assert.equal(validada.fonte, "local");
});

test("assistente: id estranho ou preço inventado -> rejeita (fallback local)", () => {
  assert.equal(
    validarRespostaWorker(
      { ok: true, resultados: [{ id: "inventado::x" }], resumo: "Loja X por 750 KZ" },
      "arroz", resultados,
    ),
    null,
  );
  assert.equal(
    validarRespostaWorker(
      { ok: true, resultados: [{ id: "n1::p1" }], resumo: "Arroz por apenas 100 KZ!" },
      "arroz", resultados,
    ),
    null,
  );
  assert.deepEqual(precosMencionados("de 750 KZ a 150 mil kwanzas"), [750, 150000]);
});

test("assistente: sem resultados diz que não encontrou, sem chamar o Worker", async () => {
  let chamou = false;
  const resposta = await perguntarAssistente("gerador silencioso", [], {
    fetchImpl: async () => { chamou = true; throw new Error("não devia chamar"); },
  });
  assert.equal(chamou, false);
  assert.match(resposta.resumo, /Não encontrei nada para/);
  assert.match(resposta.resumo, /Tenta outra palavra/);
  assert.match(resumoLocalAssistente("arroz", resultados), /750 Kz/);
});

test("assistente: Worker em baixo -> resumo local com dados reais", async () => {
  const resposta = await perguntarAssistente("arroz", resultados, {
    urlBase: "https://worker.exemplo",
    fetchImpl: async () => { throw new Error("rede em baixo"); },
  });
  assert.equal(resposta.fonte, "fallback-local");
  assert.match(resposta.resumo, /Arroz branco 1 kg/);
  assert.equal(resposta.resultados.length, 2);
});

test("registo agregado: normaliza e apaga dados pessoais", () => {
  assert.equal(normalizarConsultaAgregada("Arroz a 750Kz no Sapú!"), "arroz a 750kz no sapu");
  assert.equal(
    normalizarConsultaAgregada("liga 923 456 789 ou a@b.ao, quero telemóvel https://x.ao/y"),
    "liga ou quero telemovel",
  );
  assert.equal(normalizarConsultaAgregada("oi"), "");
});

test("registo agregado: envia só query+resultados e falha em silêncio", async () => {
  let corpo = null;
  const ok = await registarBuscaAgregada("Barbearia em Viana", 3, {
    url: "https://projeto.supabase.co",
    anonKey: "publishable",
    fetchImpl: async (_url, opcoes) => { corpo = JSON.parse(opcoes.body); return { ok: true }; },
  });
  assert.equal(ok, true);
  assert.deepEqual(corpo, { query: "barbearia em viana", resultados: 3 });

  const recusado = await registarBuscaAgregada("gerador silencioso cazenga", 0, {
    url: "https://projeto.supabase.co",
    anonKey: "publishable",
    fetchImpl: async () => ({ ok: false, status: 403 }),
  });
  assert.equal(recusado, false);
});

test("PWA: manifest, ícones e service worker coerentes", () => {
  const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.short_name, "PRODUTO");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#0b6e4f");
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  for (const icone of manifest.icons) {
    const caminho = new URL(`../public/${icone.src}`, import.meta.url);
    assert.ok(existsSync(caminho), icone.src);
    const png = readFileSync(caminho);
    // Cabeçalho PNG: largura/altura nos bytes 16..24
    assert.equal(png.readUInt32BE(16), Number(icone.sizes.split("x")[0]));
    assert.equal(png.readUInt32BE(20), Number(icone.sizes.split("x")[1]));
  }
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(sw, /offline\.html/);
  assert.match(sw, /rest\/v1\/businesses/); // cache do catálogo
  assert.match(sw, /method !== 'GET'/); // POST nunca em cache
  assert.ok(existsSync(new URL("../public/offline.html", import.meta.url)));
});
