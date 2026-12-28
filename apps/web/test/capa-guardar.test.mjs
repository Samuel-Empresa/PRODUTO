import { test } from "node:test";
import assert from "node:assert/strict";
import { fotoSegura, iconeDaCategoria, temaCapa } from "../src/lib/capa.ts";
import { alternarGuardado, analisarGuardados, lerGuardados } from "../src/lib/guardar.ts";

test("capa: ícone pela categoria (PT-AO, com e sem acentos)", () => {
  assert.equal(iconeDaCategoria("Alimentar"), "alimentar");
  assert.equal(iconeDaCategoria("Padaria"), "alimentar");
  assert.equal(iconeDaCategoria("Beleza e cuidados"), "beleza");
  assert.equal(iconeDaCategoria("Barbearia"), "beleza");
  assert.equal(iconeDaCategoria("Telemóveis e electrónica"), "telemovel");
  assert.equal(iconeDaCategoria("Moda"), "moda");
  assert.equal(iconeDaCategoria("Farmácia"), "farmacia");
  assert.equal(iconeDaCategoria("Outra coisa"), "loja");
  assert.equal(iconeDaCategoria(undefined), "loja");
});

test("capa: tema determinístico (mesma capa entre visitas/build/cliente)", () => {
  const a = temaCapa("Alimentar", "Mercearia Exemplo do Sapú");
  const b = temaCapa("Alimentar", "Mercearia Exemplo do Sapú");
  assert.deepEqual(a, b);
  assert.equal(a.rotulo, "Alimentar");
  assert.match(a.cores[0], /^#[0-9a-f]{6}$/i);
  // Sem categoria, rótulo genérico — nunca inventa categoria.
  assert.equal(temaCapa(undefined, "Loja X").rotulo, "Negócio local");
});

test("capa: foto do Payload só http(s) sem credenciais ou caminho local", () => {
  assert.equal(fotoSegura("https://cdn.exemplo.ao/foto.jpg"), "https://cdn.exemplo.ao/foto.jpg");
  assert.equal(fotoSegura("/fotos/mercearia.jpg"), "/fotos/mercearia.jpg");
  assert.equal(fotoSegura("javascript:alert(1)"), null);
  assert.equal(fotoSegura("data:image/png;base64,AAAA"), null);
  assert.equal(fotoSegura("//evil.exemplo/foto.jpg"), null);
  assert.equal(fotoSegura("https://user:pass@cdn.exemplo.ao/f.jpg"), null);
  assert.equal(fotoSegura(""), null);
  assert.equal(fotoSegura(undefined), null);
});

test("guardar: alternar adiciona/remove sem mexer na lista original", () => {
  const lista = ["mercearia-sapu"];
  assert.deepEqual(alternarGuardado(lista, "barbearia-viana"), ["mercearia-sapu", "barbearia-viana"]);
  assert.deepEqual(alternarGuardado(lista, "mercearia-sapu"), []);
  assert.deepEqual(lista, ["mercearia-sapu"]);
  assert.deepEqual(alternarGuardado(lista, "  "), ["mercearia-sapu"]);
});

test("guardar: parse defensivo do localStorage", () => {
  assert.deepEqual(analisarGuardados(null), []);
  assert.deepEqual(analisarGuardados("lixo{"), []);
  assert.deepEqual(analisarGuardados('{"a":1}'), []);
  assert.deepEqual(analisarGuardados('["a","a"," b ",3,""]'), ["a", "b"]);
  const store = { getItem: () => '["x"]', setItem: () => {} };
  assert.deepEqual(lerGuardados(store), ["x"]);
  assert.deepEqual(lerGuardados(null), []);
});
