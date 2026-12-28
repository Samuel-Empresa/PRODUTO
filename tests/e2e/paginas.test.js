// E2E (páginas): serve o build dist/ num servidor estático local e
// verifica as rotas reais — início (busca + cards), página de cada
// negócio, /registar/ — incluindo marcação de dados fictícios e o
// formato de todos os links WhatsApp renderizados.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { servirDist, obter, hrefs, linksWhatsApp, catalogoExemplo } from "./ajuda.mjs";

let servidor;
before(async () => { servidor = await servirDist(); });
after(async () => { await servidor?.fechar(); });

test("página inicial minimalista: logo + pesquisa de vidro, sem feed", async () => {
  const { status, html } = await obter(servidor.base, "/");
  assert.equal(status, 200);
  assert.match(html, /id="campo-busca"/);
  assert.match(html, /logo-grande/);
  assert.match(html, /id="btn-casa"/);
  assert.match(html, /id="btn-avatar"/);
  assert.match(html, /id="video-fundo"/);
  assert.doesNotMatch(html, /Negócios em destaque/);
  // Dados fictícios marcados como tal, nunca como reais.
  assert.match(html, /dados de exemplo fictícios/i);
  // Pré-visualização fora dos motores de busca enquanto é MVP.
  assert.match(html, /name="robots" content="noindex"/);
});

test("páginas de negócio: links WhatsApp em formato wa.me/2449XXXXXXXX com mensagem", async () => {
  let links = [];
  for (const n of catalogoExemplo()) {
    const { html } = await obter(servidor.base, `/negocio/${n.slug}/`);
    links = links.concat(linksWhatsApp(html).filter((l) => l.numero)); // exclui partilha wa.me/?text
  }
  assert.ok(links.length >= 5, `esperava vários produtos, vieram ${links.length}`);
  for (const l of links) {
    assert.match(l.numero, /^2449\d{8}$/, l.href);
    assert.match(l.mensagem, /^Olá, vi /, l.mensagem);
    assert.match(l.mensagem, /no catálogo/);
  }
});

test("página de cada negócio do exemplo existe e mostra produtos/preços/WhatsApp", async () => {
  for (const n of catalogoExemplo()) {
    const { status, html } = await obter(servidor.base, `/negocio/${n.slug}/`);
    assert.equal(status, 200, n.slug);
    assert.ok(html.includes(n.nome), n.slug);
    assert.match(html, /fictício/i, `${n.slug} deve estar marcado como fictício`);
    for (const p of n.produtos) {
      assert.ok(html.includes(p.nome), `${n.slug}: falta produto ${p.nome}`);
    }
    const links = linksWhatsApp(html);
    assert.ok(
      links.some((l) => l.numero === n.whatsapp),
      `${n.slug}: falta link WhatsApp do negócio`,
    );
    // NIF/alvará nunca aparecem na página pública.
    assert.doesNotMatch(html, /\bNIF\b/i, n.slug);
  }
});

test("páginas de negócio do catálogo resolvem (sem 404)", async () => {
  const internos = catalogoExemplo().map((n) => `/negocio/${n.slug}/`);
  assert.ok(internos.length >= 3);
  for (const caminho of internos) {
    const { status } = await obter(servidor.base, caminho);
    assert.equal(status, 200, caminho);
  }
});

test("rota inexistente devolve 404 (não finge página)", async () => {
  const { status } = await obter(servidor.base, "/negocio/nao-existe/");
  assert.equal(status, 404);
});
