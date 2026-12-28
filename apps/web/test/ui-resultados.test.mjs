import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const render = readFileSync(new URL("../src/lib/render.ts", import.meta.url), "utf8");
const index = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
test("UI resultados: lista favicon/título/meta sem estrelas inventadas", () => {
  assert.match(render, /export function resultadoLista/);
  assert.match(render, /res-favicon/); assert.match(render, /res-titulo/);
  assert.doesNotMatch(render, /★/);
});
test("UI resultados: grelha 2 colunas com guardar", () => {
  assert.match(render, /export function cartaoGrelha/);
  assert.match(css, /\.grelha\{display:grid;grid-template-columns:1fr 1fr/);
});
test("UI inicial/resultados: logo, separadores, visão IA, perguntas, relacionadas", () => {
  for (const t of ["logo-grande","separadores","Visão geral IA","As pessoas também perguntam","As pessoas também pesquisam","btn-limpar","btn-tema"])
    assert.ok(index.includes(t), t);
  assert.match(css, /body\.pesquisando\{[^}]*background:#202124/);
});
test("UI inicial minimalista: só logo + barra de pesquisa, sem feed/categorias/exemplos", () => {
  for (const t of ["logo-grande", "campo-busca", "btn-voz", "btn-camara", "nota-exemplo"])
    assert.ok(index.includes(t), t);
  for (const t of ["data-exemplo", 'class="atalhos"', "Negócios em destaque", "aviso-exemplo", "cartaoResultado(r)"])
    assert.ok(!index.includes(t), `não devia estar na inicial: ${t}`);
  // resultados/assistente existem mas só depois de pesquisar
  assert.match(css, /body:not\(\.pesquisando\) \.conteudo\{display:none\}/);
  assert.match(css, /\.hero\{display:flex;flex-direction:column;min-height:calc\(100svh/);
});
