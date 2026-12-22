import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MINIMO_PRIVACIDADE, normalizarConsultaProcura, limparDadosPessoais,
  categoriaDoTermo, sugestaoCaptura, prioridadesCaptura,
} from '../src/index.js';

const AGORA = '2026-12-21T18:00:00Z';
const busca = (query, resultados, created_at = '2026-12-20T10:00:00Z') =>
  ({ query, resultados, created_at });
const repetir = (n, query, resultados, quando) =>
  Array.from({ length: n }, () => busca(query, resultados, quando));

test('agrupamento: sinónimos PT-AO e bairro da frase juntam a mesma procura', () => {
  const { prioridades, resumo } = prioridadesCaptura([
    ...repetir(2, 'celular samsung barato em Viana', 0),
    ...repetir(2, 'telemovel samsung em Viana', 0),
    ...repetir(1, 'fone samsung na Viana', 1),
  ], { agora: AGORA });
  assert.equal(resumo.consideradas, 5);
  assert.equal(prioridades.length, 1);
  const [grupo] = prioridades;
  assert.equal(grupo.termo, 'telemovel samsung');
  assert.equal(grupo.bairro, 'Viana');
  assert.equal(grupo.categoria, 'telemoveis-electronica');
  assert.equal(grupo.buscas, 5);
  assert.equal(grupo.semResultado, 4);
  assert.equal(grupo.poucosResultados, 1);
  assert.equal(grupo.ultimaProcura, '2026-12-20T10:00:00.000Z');
  assert.match(grupo.sugestao, /telemóveis\/electrónica/);
  assert.match(grupo.sugestao, /Viana/);
});

test('privacidade: grupo abaixo do mínimo fica oculto, só entra no resumo', () => {
  const { prioridades, porCategoria, resumo } = prioridadesCaptura([
    ...repetir(MINIMO_PRIVACIDADE - 1, 'painel solar 200w', 0),
    ...repetir(MINIMO_PRIVACIDADE, 'gerador silencioso', 0),
  ], { agora: AGORA });
  assert.deepEqual(prioridades.map((p) => p.termo), ['gerador silencioso']);
  assert.equal(resumo.gruposOcultosPrivacidade, 1);
  assert.equal(resumo.buscasOcultasPrivacidade, MINIMO_PRIVACIDADE - 1);
  // A categoria junta os dois (5 buscas ≥ mínimo) sem revelar o termo raro.
  assert.equal(porCategoria[0].categoria, 'telemoveis-electronica');
  assert.equal(porCategoria[0].buscas, 5);
  assert.ok(!JSON.stringify(prioridades).includes('painel'));
});

test('privacidade: dados pessoais na consulta nunca chegam à saída', () => {
  assert.equal(limparDadosPessoais('arroz 923 000 001 teste@exemplo.ao'), 'arroz');
  const { prioridades } = prioridadesCaptura(
    repetir(3, 'arroz liga 923000001 ou samuel@exemplo.ao', 0),
    { agora: AGORA });
  assert.equal(prioridades.length, 1);
  const texto = JSON.stringify(prioridades);
  assert.ok(!texto.includes('923000001'));
  assert.ok(!texto.includes('samuel@exemplo'));
  assert.ok(!texto.includes('@'));
});

test('buscas com resultados suficientes são excluídas da procura', () => {
  const { prioridades, resumo } = prioridadesCaptura([
    ...repetir(4, 'arroz 1 kg', 6),
    ...repetir(3, 'arroz 1 kg', 2), // poucos resultados: ainda conta
    ...repetir(3, 'feijao', 3), // acima do limiar: fora
  ], { agora: AGORA });
  assert.equal(resumo.excluidasComResultados, 7);
  assert.equal(resumo.consideradas, 3);
  assert.deepEqual(prioridades.map((p) => p.termo), ['arroz']);
  assert.equal(prioridades[0].poucosResultados, 3);
  assert.equal(prioridades[0].semResultado, 0);
});

test('ranking explicável: sem resultado > poucos, recência e prioridade desempatam', () => {
  const { prioridades } = prioridadesCaptura([
    // 4 buscas antigas com poucos resultados, categoria prioridade 2.
    ...repetir(4, 'sapatilhas nike', 2, '2026-09-01T10:00:00Z'),
    // 3 buscas recentes sem resultado, categoria prioridade 1.
    ...repetir(3, 'corte de cabelo no Cazenga', 0, '2026-12-21T09:00:00Z'),
  ], { agora: AGORA });
  assert.equal(prioridades[0].termo, 'corte');
  assert.equal(prioridades[0].bairro, 'Cazenga');
  assert.ok(prioridades[0].pontos > prioridades[1].pontos);
  assert.ok(prioridades[0].motivos.some((m) => m.includes('sem nenhum resultado')));
  assert.ok(prioridades[0].motivos.some((m) => m.includes('últimos 7 dias')));
  assert.ok(prioridades[0].motivos.some((m) => m.includes('prioritária')));
  assert.match(prioridades[0].sugestao, /barbearia ou salão/);
});

test('agregados por categoria e por bairro respeitam o mesmo limiar', () => {
  const { porCategoria, porBairro, resumo } = prioridadesCaptura([
    ...repetir(3, 'arroz no Sapú', 0),
    ...repetir(3, 'feijao no Sapú', 0),
    ...repetir(2, 'oleo em Viana', 0), // bairro/categoria contam no total
    ...repetir(3, 'gerador', 0), // sem bairro indicado
  ], { agora: AGORA });
  const alimentar = porCategoria.find((c) => c.categoria === 'alimentar');
  assert.equal(alimentar.buscas, 8);
  const sapu = porBairro.find((b) => b.bairro === 'Sapú');
  assert.equal(sapu.buscas, 6);
  assert.ok(!porBairro.some((b) => b.bairro === 'Viana')); // 2 < mínimo
  assert.equal(resumo.semBairroIndicado, 3);
});

test('farmácia: procura registada mas sugestão diz para não captar já', () => {
  const { prioridades } = prioridadesCaptura(
    repetir(3, 'remedio para dor', 0), { agora: AGORA });
  assert.equal(prioridades[0].categoria, 'farmacia-saude');
  assert.match(prioridades[0].sugestao, /não abordar já/);
  assert.ok(prioridades[0].motivos.some((m) => m.includes('fora da captura')));
  assert.match(sugestaoCaptura({ categoria: 'outro', termo: 'xpto', bairro: null }),
    /confirmar o tipo no terreno/);
});

test('normalização: preço, genéricos e quantidade fora; bairro indicado ganha', () => {
  const n = normalizarConsultaProcura('loja perto de mim que vende arroz a 750KZ');
  assert.equal(n.termo, 'arroz');
  assert.equal(n.categoria, 'alimentar');
  assert.equal(n.bairro, null);
  const comBairro = normalizarConsultaProcura('gerador', 'Sapú 2');
  assert.equal(comBairro.bairro, 'Sapú 2');
  assert.equal(normalizarConsultaProcura('   '), null);
  assert.equal(normalizarConsultaProcura(null), null);
  assert.equal(categoriaDoTermo(['desconhecido']), 'outro');
});

test('dados vazios/inválidos não rebentam nem inventam prioridades', () => {
  for (const entrada of [[], null, undefined, 'não é lista']) {
    const { prioridades, porCategoria, porBairro, resumo } =
      prioridadesCaptura(entrada, { agora: AGORA });
    assert.deepEqual(prioridades, []);
    assert.deepEqual(porCategoria, []);
    assert.deepEqual(porBairro, []);
    assert.equal(resumo.consideradas, 0);
  }
  const { prioridades, resumo } = prioridadesCaptura([
    null, 42, {}, { query: '', resultados: 0 },
    { query: 'arroz', resultados: null },
    { query: 'arroz', resultados: -1 },
    { query: 'arroz', resultados: 'muitos' },
    { query: 'arroz', resultados: 0, created_at: 'data inválida' },
    ...repetir(2, 'arroz', 0),
  ], { agora: AGORA });
  assert.equal(resumo.invalidas, 7);
  assert.equal(resumo.consideradas, 3);
  assert.equal(prioridades.length, 1);
  assert.equal(prioridades[0].ultimaProcura, '2026-12-20T10:00:00.000Z');
});

test('opções: mínimo, limiar de resultados e limite são respeitados', () => {
  const buscas = [
    ...repetir(2, 'gerador', 0),
    ...repetir(5, 'arroz', 1),
    ...repetir(4, 'feijao', 0),
  ];
  const estrito = prioridadesCaptura(buscas, { agora: AGORA, maxResultados: 0 });
  assert.deepEqual(estrito.prioridades.map((p) => p.termo), ['feijao']);
  const minimo2 = prioridadesCaptura(buscas, { agora: AGORA, minimoContagem: 2, limite: 2 });
  assert.equal(minimo2.prioridades.length, 2);
  assert.equal(minimo2.prioridades[0].termo, 'feijao'); // 4×2+bónus > arroz 5×1+bónus
});
