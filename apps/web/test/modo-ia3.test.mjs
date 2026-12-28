import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  contemContactoInventado,
  renderizarRespostaSegura,
  validarRespostaWorker,
} from "../src/lib/assistente.ts";

const resultado = (negocioId, produtoId, nome, negocio, precoKz) => ({
  negocio: { id: negocioId, slug: negocioId, nome: negocio, categoria: "Alimentar", bairro: "Sapú 2", cidade: "Luanda", tags: [], produtos: [] },
  produto: { id: produtoId, nome, tipo: "produto", precoKz, tags: [] },
  distanciaKm: null,
});
const resultados = [
  resultado("n1", "p1", "Arroz branco 1 kg", "Mercado Exemplo", 750),
  resultado("n1", "p2", "Arroz 5 kg", "Mercado Exemplo", 3400),
];

test("resposta segura: parágrafos, lista e negrito; HTML cru escapado", () => {
  const html = renderizarRespostaSegura(
    "Encontrei **2 opções** para ti.\n\n- **Arroz 5 kg** — Mercado Exemplo, 3.400 Kz\n- Arroz 1 kg — 750 Kz\n\nConfirma no WhatsApp do negócio.",
  );
  assert.match(html, /<p>Encontrei <strong>2 opções<\/strong> para ti\.<\/p>/);
  assert.match(html, /<ul class="resposta-lista"><li><strong>Arroz 5 kg<\/strong> — Mercado Exemplo, 3\.400 Kz<\/li>/);
  assert.match(html, /<p>Confirma no WhatsApp do negócio\.<\/p>/);
  const mau = renderizarRespostaSegura('<script>alert(1)</script> <img src=x onerror=alert(1)> **ok**');
  assert.doesNotMatch(mau, /<script>|<img/);
  assert.match(mau, /&lt;script&gt;/);
  assert.match(mau, /<strong>ok<\/strong>/);
  // título/link markdown não viram HTML
  assert.doesNotMatch(renderizarRespostaSegura("# Título\n\n[clique](https://evil.example)"), /<h1|<a /);
});

test("validação: link/telefone/e-mail inventados no resumo -> rejeita", () => {
  for (const resumo of [
    "Arroz por 750 Kz, liga +244 923 456 789",
    "Vê em https://loja.example/arroz por 750 Kz",
    "Escreve para loja@example.com, 750 Kz",
    "[Arroz](https://evil.example) por 750 Kz",
  ]) {
    assert.equal(contemContactoInventado(resumo), true, resumo);
    assert.equal(
      validarRespostaWorker(
        { ok: true, resultados: [{ id: "n1::p1" }], resumo, fonte: "ia" },
        "arroz", resultados,
      ),
      null, resumo,
    );
  }
  // preços formatados e quantidades curtas não são telefone
  assert.equal(contemContactoInventado("Arroz 5 kg por 3.400 Kz, 2 opções"), false);
  const ok = validarRespostaWorker(
    {
      ok: true,
      resultados: [{ id: "n1::p2" }],
      resumo: "A melhor é **Arroz 5 kg**, 3.400 Kz.\n\n- **Arroz 5 kg** — Mercado Exemplo, 3.400 Kz",
      sugestoes: ["arroz mais barato", "liga 923456789"],
      fonte: "ia",
    },
    "arroz", resultados,
  );
  assert.equal(ok.fonte, "ia");
  assert.deepEqual(ok.sugestoes, ["arroz mais barato"]);
});

test("modo IA 3: barra acima/alinhada, rodapé escondido, chips simples", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  const index = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  const bloco = css.slice(css.indexOf("MODO IA 3"));
  assert.ok(bloco.length > 0, "secção MODO IA 3 existe");
  // rodapé não aparece neste modo
  assert.match(bloco, /body\.modo-ia-ativo \.rodape\{display:none\}/);
  // barra flutuante acima da safe-area e alinhada às margens do conteúdo (16px)
  assert.match(bloco, /bottom:calc\(22px \+ env\(safe-area-inset-bottom/);
  assert.match(bloco, /width:min\(688px,calc\(100% - 32px\)\)/);
  // sem vazio enorme: padding só para a barra não tapar a última linha
  assert.match(bloco, /body\.modo-ia-ativo \.conteudo\{padding-bottom:104px\}/);
  assert.doesNotMatch(bloco, /padding-bottom:112px/);
  // sugestões: chips enquadrados, sem linhas com divisória a toda a largura
  assert.match(bloco, /\.seguimentos\{display:flex;flex-wrap:wrap/);
  assert.match(bloco, /\.seguimentos button\{[^}]*border-radius:999px/);
  assert.match(bloco, /prefers-reduced-motion:reduce/);
  // resposta enquadrada + rótulo honesto quando é resumo local
  assert.match(index, /renderizarRespostaSegura\(resposta\.resumo\)/);
  assert.match(index, /Resumo do catálogo — a IA não respondeu agora/);
  assert.match(index, /class="modo-ia-sub">Continuar a conversa</);
});
