// E2E (fluxo): consulta da documentação → intenção → ranking → card →
// link WhatsApp correcto, conferido contra o HTML realmente gerado (dist/).
//
// Consultas: ideia_app_catalogo_especificacoes.md §2.1,
// funcional_plataforma.md CU-001..CU-004, estrutura_marketing.md §3.
// Dados: catálogo de exemplo FICTÍCIO (marcado como tal na página).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  extrairIntencao,
  classificarResultados,
  resumoLocal,
  formatarKz,
} from "../../packages/busca/src/index.js";
import { normalizarWhatsapp } from "../../packages/registo/src/index.js";
import { servirDist, obter, linksWhatsApp, catalogoExemplo } from "./ajuda.mjs";

const negocios = catalogoExemplo();

// Candidatos no formato que o ranking consome (como viriam do Supabase).
function candidatos() {
  return negocios.flatMap((n) =>
    n.produtos.map((p) => ({
      id: p.id,
      nome: p.nome,
      negocio: n.nome,
      categoria: n.categoria,
      preco_kz: p.precoKz,
      lat: n.latitude,
      lng: n.longitude,
      stock: 5,
      _negocio: n,
      _produto: p,
    })),
  );
}

// Só candidatos que correspondem aos termos (o MiniSearch/Upstash faz
// esta parte em produção; aqui filtra-se por termo para o fluxo ser
// determinístico sem browser).
function buscar(consulta, opcoes = {}) {
  const intencao = extrairIntencao(consulta);
  const todos = candidatos();
  const relevantes = intencao.termos.length
    ? todos.filter((c) => {
        const texto = `${c.nome} ${c.negocio} ${c.categoria} ${c._produto.tags.join(" ")}`
          .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        return intencao.termos.some((t) => texto.includes(t));
      })
    : todos;
  // Quem procura telemóvel para comprar não quer reparação no topo —
  // filtro que hoje vive no frontend (apps/web/src/lib/busca.ts).
  // ACHADO: @produto/busca sozinho não faz isto ("Troca de ecrã S20",
  // 45.000 Kz, ganharia o "mais barato"); ver tests/e2e/README.md.
  const semReparacao = /telemovel|celular/.test(intencao.termos.join(" ")) &&
      !/reparacao|ecra|conserto/.test(intencao.termos.join(" "))
    ? relevantes.filter((c) => !/reparacao|troca de ecra|conserto/.test(
        c.nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()))
    : relevantes;
  return { intencao, resultados: classificarResultados(semReparacao, intencao, opcoes) };
}

let servidor;
before(async () => { servidor = await servirDist(); });
after(async () => { await servidor?.fechar(); });

test("CU-001: 'loja perto de mim que vende arroz a 750KZ' → arroz no topo, card e WhatsApp correctos", async () => {
  const sapu = { lat: -8.914, lng: 13.312 }; // Sapú 2 (exemplo)
  const { intencao, resultados } = buscar(
    "loja perto de mim que vende um kilo de arroz a 750KZ",
    { localizacao: sapu },
  );
  assert.equal(intencao.querPerto, true);
  assert.equal(intencao.precoAlvoKz, 750);
  assert.ok(resultados.length >= 2, "deve encontrar arroz em mais de um negócio");
  assert.match(resultados[0].nome, /Arroz/);

  // O primeiro resultado tem de existir como card/página real no build,
  // com link wa.me para o número do negócio e mensagem pré-preenchida.
  const primeiro = resultados[0];
  const negocio = negocios.find((n) => n.nome === primeiro.negocio);
  const { status, html } = await obter(servidor.base, `/negocio/${negocio.slug}/`);
  assert.equal(status, 200);
  const links = linksWhatsApp(html);
  const esperado = links.find(
    (l) => l.numero === negocio.whatsapp && l.mensagem.includes(primeiro.nome),
  );
  assert.ok(esperado, `link WhatsApp do produto não encontrado em /negocio/${negocio.slug}/`);
  assert.match(esperado.numero, /^2449\d{8}$/, "número wa.me em formato internacional AO");
  assert.ok(
    esperado.mensagem.includes(formatarKz(primeiro.precoKz).replace("KZ", "Kz")),
    `mensagem deve citar o preço: ${esperado.mensagem}`,
  );
  assert.match(esperado.mensagem, /Ainda está disponível\?/);
});

test("CU-002: 'celular semelhante ao S20 mais barato' → telemóveis comparáveis no topo, sem reparação", () => {
  const { intencao, resultados } = buscar(
    "qual é o celular semelhante ao S20 mais barato?",
  );
  assert.equal(intencao.querMaisBarato, true);
  assert.ok(resultados.length >= 3);
  // Nunca um serviço de reparação como "telemóvel mais barato".
  assert.ok(resultados.every((r) => !/ecrã|reparação/i.test(r.nome)));
  // Topo = opções comparáveis ao S20 e mais baratas que o S20 (165.000 Kz):
  // A14 (98.000, o mais barato) e S20 FE (145.000, o mais semelhante).
  // ACHADO: a ordem entre os dois diverge — frontend ordena só por preço
  // (A14 primeiro); @produto/busca pondera semelhança (S20 FE pode vir
  // primeiro). Decisão de produto por fechar; ver tests/e2e/README.md.
  const topo = resultados.slice(0, 3).map((r) => r.nome).join(" | ");
  assert.match(topo, /A14/);
  assert.ok(resultados[0].precoKz < 165000);
  assert.ok(resultados.some((r) => r.precoKz === 98000));
});

test("busca por serviço: 'barbearia mais barata' → corte mais barato primeiro", () => {
  const { resultados } = buscar("barbearia mais barata");
  assert.ok(resultados.length >= 2);
  assert.equal(resultados[0].precoKz, 1000); // corte criança, exemplo Viana
});

test("preço máximo filtra: 'arroz até 720KZ' só devolve dentro do tecto", () => {
  const { intencao, resultados } = buscar("arroz até 720KZ");
  assert.equal(intencao.precoMaxKz, 720);
  assert.ok(resultados.length >= 1);
  assert.ok(resultados.every((r) => r.precoKz <= 720));
});

test("CU-004: sem resultados → resumo honesto, sem inventar negócios", () => {
  const { intencao, resultados } = buscar("loja de chips holográficos");
  assert.equal(resultados.length, 0);
  const { resumo } = resumoLocal(intencao, resultados);
  assert.match(resumo, /Não encontrei/);
});

test("WhatsApp de exemplo são fictícios seguros: formato wa.me mas prefixo 90 não atribuído", () => {
  // Os exemplos usam 244 90000000x: formato internacional correcto para
  // demonstrar o link, mas o validador de registo recusa-os (exige
  // 9[1-9]...), ou seja nunca são números reais de ninguém. Um registo
  // real com esse número seria recusado — comportamento desejado.
  for (const n of negocios) {
    assert.match(n.whatsapp, /^24490000000\d$/, n.nome);
    assert.equal(normalizarWhatsapp(n.whatsapp).ok, false, n.nome);
  }
  assert.equal(normalizarWhatsapp("923456789").ok, true);
});
