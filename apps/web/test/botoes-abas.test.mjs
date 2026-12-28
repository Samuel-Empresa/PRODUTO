import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sugestoesDoCatalogo } from "../src/lib/sugestoes.ts";
import { embedVideoSeguro } from "../src/lib/video.ts";
import { dimensoesAlvo, interpretarRespostaFoto, validarFoto } from "../src/lib/foto-busca.ts";
import { negociosComVideo, negociosUnicos, ordenarProdutos } from "../src/lib/resultados.ts";

const negocio = (slug, nome, produtos, extra = {}) => ({
  id: slug, slug, nome, categoria: "Alimentar", bairro: "Sapú 2",
  cidade: "Luanda", whatsapp: "+244923456789", tags: [], produtos, ...extra,
});
const produto = (id, nome, precoKz, extra = {}) => ({
  id, nome, tipo: "produto", precoKz, tags: [], ...extra,
});
const catalogo = [
  negocio("mercearia", "Mercearia Exemplo do Sapú", [
    produto("a1", "Arroz branco 1 kg", 750),
    produto("a5", "Arroz branco 5 kg", 3400),
  ]),
  negocio("barbearia", "Barbearia Exemplo", [produto("c1", "Corte de cabelo", null)]),
];

test("sugestões: só do catálogo real, produto antes de negócio", () => {
  const s = sugestoesDoCatalogo(catalogo, "arr");
  assert.equal(s[0].texto, "Arroz branco 1 kg");
  assert.equal(s[0].tipo, "produto");
  assert.ok(s.every((x) => x.texto !== "arr"));
  assert.deepEqual(sugestoesDoCatalogo(catalogo, "xyz"), []);
  assert.deepEqual(sugestoesDoCatalogo(catalogo, "a"), []);
  assert.ok(sugestoesDoCatalogo(catalogo, "sapu").some((x) => x.tipo === "bairro"));
});

test("vídeo: só embed YouTube-nocookie/Vimeo, resto recusado", () => {
  assert.equal(
    embedVideoSeguro("https://www.youtube.com/watch?v=abcDEF123_-").embed,
    "https://www.youtube-nocookie.com/embed/abcDEF123_-",
  );
  assert.equal(
    embedVideoSeguro("https://youtu.be/abcDEF123_-").fonte, "youtube");
  assert.equal(
    embedVideoSeguro("https://vimeo.com/123456789").embed,
    "https://player.vimeo.com/video/123456789",
  );
  for (const mau of ["http://youtube.com/watch?v=abcDEF123_-",
    "https://evil.example/embed/1", "javascript:alert(1)", "", null,
    "https://youtube.com/watch?v=<script>"]) {
    assert.equal(embedVideoSeguro(mau), null, String(mau));
  }
});

test("foto-busca: validação, compressão e resposta", () => {
  assert.equal(validarFoto({ type: "image/jpeg", size: 1000 }), null);
  assert.match(validarFoto({ type: "image/gif", size: 1000 }), /JPG/);
  assert.match(validarFoto({ type: "image/png", size: 20 * 1024 * 1024 }), /10 MB/);
  assert.deepEqual(dimensoesAlvo(4000, 3000), { largura: 1024, altura: 768 });
  assert.deepEqual(dimensoesAlvo(800, 600), { largura: 800, altura: 600 });
  assert.equal(interpretarRespostaFoto({ ok: true, termo: " arroz branco " }).termo, "arroz branco");
  assert.equal(interpretarRespostaFoto({ ok: false, termo: "arroz" }), null);
  assert.equal(interpretarRespostaFoto(null), null);
});

test("abas: negócios sem duplicados, produtos ordenáveis, vídeos reais", () => {
  const resultados = [
    { negocio: catalogo[0], produto: catalogo[0].produtos[1], distanciaKm: null },
    { negocio: catalogo[0], produto: catalogo[0].produtos[0], distanciaKm: null },
    { negocio: catalogo[1], produto: catalogo[1].produtos[0], distanciaKm: null },
  ];
  assert.deepEqual(negociosUnicos(resultados).map((n) => n.slug), ["mercearia", "barbearia"]);
  assert.deepEqual(
    ordenarProdutos(resultados, "preco-asc").map((r) => r.produto.precoKz),
    [750, 3400, null],
  );
  assert.deepEqual(
    ordenarProdutos(resultados, "preco-desc").map((r) => r.produto.precoKz),
    [3400, 750, null],
  );
  assert.deepEqual(negociosComVideo(resultados), []);
  const comVideo = [{ ...resultados[0], negocio: { ...catalogo[0], videoUrl: "https://youtu.be/abcDEF123_-" } }];
  assert.equal(negociosComVideo(comVideo).length, 1);
});

test("render: cartão negócio, imagem ilustração identificada, vídeo seguro", () => {
  const render = readFileSync(new URL("../src/lib/render.ts", import.meta.url), "utf8");
  assert.match(render, /export function cartaoNegocio/);
  assert.match(render, /export function cartaoImagem/);
  assert.match(render, /Ilustração/);
  assert.match(render, /data-imagem-abrir/);
  assert.match(render, /export function videoNegocio/);
  assert.match(render, /embedVideoSeguro\(negocio\.videoUrl\)/);
});

test("UI vidro+vídeo fundo: superfícies, véu, fallbacks, inicial mínima", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  const base = readFileSync(new URL("../src/layouts/Base.astro", import.meta.url), "utf8");
  const index = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  assert.match(css, /backdrop-filter:var\(--desfoque\)/);
  assert.match(css, /prefers-reduced-transparency/);
  assert.match(css, /@supports not \(\(backdrop-filter/);
  assert.match(css, /\.fundo-veu/);
  assert.match(css, /body\.pesquisando \.fundo-veu\{background:rgba\(32,33,36,\.90\)\}/);
  assert.match(base, /id="video-fundo" muted loop playsinline preload="none"/);
  assert.match(base, /prefers-reduced-motion/);
  assert.match(base, /saveData/);
  assert.match(base, /visibilitychange/);
  for (const id of ["btn-casa", "btn-avatar", "menu-guardados", "campo-foto",
    "sugestoes", "modo-ia", "imagens-sec", "videos-sec", "ordenar-produtos",
    "dialogo-guardados", "dialogo-imagem"]) {
    assert.ok(index.includes(id), id);
  }
  assert.ok(!index.includes("Pesquisar por foto (ainda não disponível)"));
});

test("vidro 2 achatado: sem pílulas duplicadas, pesquisa é a única pílula-herói", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  const index = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  const achatado = css.slice(css.indexOf("VIDRO 2"));
  assert.ok(achatado.length > 0, "secção VIDRO 2 existe");
  // barra superior sem contentor
  assert.match(achatado, /\.topo-barra\{[^}]*background:none/);
  assert.match(achatado, /\.topo-barra\{[^}]*border-radius:0/);
  // abas simples com divisória, sem forma de cartão
  assert.match(achatado, /\.separadores\{[^}]*border-radius:0/);
  assert.match(achatado, /\.separadores\{[^}]*border-bottom:1px solid var\(--borda\)/);
  assert.match(achatado, /\.separadores\{[^}]*box-shadow:none/);
  // Ouvir dentro do bloco da resposta, sem contentor próprio
  assert.ok(index.includes('id="ouvir-slot-visao"'));
  assert.ok(index.includes('id="ouvir-slot-modo"'));
  assert.ok(index.indexOf('id="btn-ouvir"') > index.indexOf('id="visao-ia"'),
    "btn-ouvir vive dentro da Visão IA, não solto entre pesquisa e abas");
  assert.match(achatado, /\.btn-ouvir\{[^}]*background:none/);
  // secções e resultados achatados; vidro fica em cartões genuínos/flutuantes
  assert.match(achatado, /\.res-item\{[^}]*background:none/);
  assert.match(achatado, /\.rodape-minimo nav\{[^}]*background:none/);
  assert.match(css, /\.linha-busca\{border-radius:999px\}/);
  assert.match(css, /\.menu-avatar\{/);
});

test("Modo IA: campo Perguntar fixo em baixo, sem duplicar formulário", () => {
  const css = readFileSync(new URL("../src/styles/global.css", import.meta.url), "utf8");
  const index = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
  // um só formulário/campo no DOM — reutilizado, não duplicado
  assert.equal(index.split('id="form-chat"').length - 1, 1);
  assert.equal(index.split('id="campo-chat"').length - 1, 1);
  // classe ligada só na aba IA com consulta, removida ao limpar
  assert.match(index, /classList\.toggle\('modo-ia-ativo', sep === 'ia' && Boolean\(ultimaConsulta\)\)/);
  assert.match(index, /classList\.remove\('modo-ia-ativo'\)/);
  // barra fixa com safe-area e espaço no conteúdo para não tapar nada
  const fixo = css.slice(css.indexOf("campo \"Perguntar\" fixo"));
  assert.ok(fixo.length > 0, "secção do campo fixo existe");
  assert.match(fixo, /body\.modo-ia-ativo #form-chat\{[^}]*position:fixed/);
  assert.match(fixo, /env\(safe-area-inset-bottom/);
  assert.match(fixo, /body\.modo-ia-ativo \.conteudo\{padding-bottom:/);
  assert.match(fixo, /scroll-margin-bottom/);
  // uma só pílula de vidro: campo sem borda + botão circular de enviar
  assert.match(index, /placeholder="Pergunta ao assistente…"/);
  assert.match(index, /id="btn-chat" aria-label="Perguntar"/);
  assert.doesNotMatch(index, /id="btn-chat"[^>]*>Perguntar</);
  const pilula = css.slice(css.indexOf("PERGUNTAR 2"));
  assert.match(pilula, /\.linha-chat\{[^}]*border-radius:999px/);
  assert.match(pilula, /\.linha-chat input\{[^}]*border:0/);
  assert.match(pilula, /\.btn-enviar\{[^}]*width:44px;height:44px[^}]*border-radius:50%/);
  // microfone funcional dentro da pílula + enviar circular separado
  assert.match(index, /id="btn-voz-chat" aria-label="Ditar a pergunta por voz"/);
  assert.match(index, /vozChat = criarBuscaVoz/);
  assert.match(css, /#form-chat\{display:flex/);
  assert.match(css, /\.btn-enviar\{width:52px;height:52px/);
  // sem título/nota duplicados atrás da barra fixa no Modo IA
  assert.match(pilula, /body\.modo-ia-ativo \.assistente h2,\s*body\.modo-ia-ativo \.assistente \.nota\{display:none\}/);
});
