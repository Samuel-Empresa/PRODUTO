import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS_EVENTO, validarEvento, agregarMetricas, metricasDoNegocio,
  eventosDemoMetricas,
} from '../src/index.js';

// Meio-dia em Luanda (UTC+1) para as fronteiras de dia serem claras.
const AGORA = '2026-12-22T11:00:00Z';
const ev = (business_id, tipo, created_at) => ({ business_id, tipo, created_at });

test('totais por negócio e tipo, separados entre negócios', () => {
  const { porNegocio, resumo } = agregarMetricas([
    ev('neg-1', 'whatsapp', '2026-12-22T08:00:00Z'),
    ev('neg-1', 'whatsapp', '2026-12-21T08:00:00Z'),
    ev('neg-1', 'visualizacao', '2026-12-22T09:00:00Z'),
    ev('neg-2', 'visualizacao', '2026-12-22T09:00:00Z'),
  ], { agora: AGORA });
  assert.deepEqual(resumo, { validos: 4, invalidos: 0 });
  assert.equal(porNegocio['neg-1'].whatsapp.total, 2);
  assert.equal(porNegocio['neg-1'].visualizacao.total, 1);
  assert.equal(porNegocio['neg-2'].whatsapp.total, 0);
  assert.equal(porNegocio['neg-2'].visualizacao.total, 1);
});

test('janelas de 7 e 30 dias (dias de Luanda, fronteiras incluídas)', () => {
  const { porNegocio } = agregarMetricas([
    ev('neg-1', 'whatsapp', '2026-12-22T10:00:00Z'), // hoje
    ev('neg-1', 'whatsapp', '2026-12-16T10:00:00Z'), // há 6 dias: dentro dos 7
    ev('neg-1', 'whatsapp', '2026-12-15T10:00:00Z'), // há 7 dias: fora dos 7, dentro dos 30
    ev('neg-1', 'whatsapp', '2026-11-23T10:00:00Z'), // há 29 dias: dentro dos 30
    ev('neg-1', 'whatsapp', '2026-11-22T10:00:00Z'), // há 30 dias: só no total
  ], { agora: AGORA });
  const w = porNegocio['neg-1'].whatsapp;
  assert.deepEqual(w, { total: 5, ultimos7Dias: 2, ultimos30Dias: 4 });
});

test('série diária: 30 dias, zeros incluídos, eventos no dia certo', () => {
  const m = metricasDoNegocio([
    ev('neg-1', 'visualizacao', '2026-12-22T08:00:00Z'),
    ev('neg-1', 'visualizacao', '2026-12-22T09:30:00Z'),
    ev('neg-1', 'whatsapp', '2026-12-20T08:00:00Z'),
    ev('neg-1', 'whatsapp', '2026-10-01T08:00:00Z'), // fora da série
  ], 'neg-1', { agora: AGORA });
  assert.equal(m.serieDiaria.length, 30);
  assert.equal(m.serieDiaria[0].dia, '2026-11-23');
  assert.deepEqual(m.serieDiaria.at(-1),
    { dia: '2026-12-22', whatsapp: 0, visualizacao: 2 });
  assert.deepEqual(m.serieDiaria.at(-3),
    { dia: '2026-12-20', whatsapp: 1, visualizacao: 0 });
  assert.equal(m.serieDiaria.filter((d) => d.whatsapp || d.visualizacao).length, 2);
});

test('rejeição: tipo desconhecido, sem negócio, data inválida ou futura', () => {
  const { porNegocio, resumo } = agregarMetricas([
    ev('neg-1', 'clique', '2026-12-22T08:00:00Z'),
    ev('', 'whatsapp', '2026-12-22T08:00:00Z'),
    ev(null, 'whatsapp', '2026-12-22T08:00:00Z'),
    ev('neg-1', 'whatsapp', 'não é data'),
    ev('neg-1', 'whatsapp', null),
    ev('neg-1', 'whatsapp', '2026-12-23T08:00:00Z'), // futuro
    null, 'lixo', 42,
    ev('neg-1', 'whatsapp', '2026-12-22T08:00:00Z'), // único válido
  ], { agora: AGORA });
  assert.deepEqual(resumo, { validos: 1, invalidos: 9 });
  assert.equal(porNegocio['neg-1'].whatsapp.total, 1);
  assert.deepEqual(TIPOS_EVENTO, ['whatsapp', 'visualizacao']);
  assert.equal(validarEvento(ev('neg-1', 'whatsapp', '2026-12-22T08:00:00Z'), AGORA).tipo, 'whatsapp');
});

test('privacidade: campos pessoais extra nunca chegam à saída', () => {
  const m = metricasDoNegocio([{
    business_id: 'neg-1', tipo: 'whatsapp',
    created_at: '2026-12-22T08:00:00Z',
    ip: '41.0.0.1', user_agent: 'Mozilla', telefone: '923000001',
    email: 'alguem@exemplo.ao', latitude: -8.8, longitude: 13.2,
  }], 'neg-1', { agora: AGORA });
  const texto = JSON.stringify(m);
  for (const proibido of ['41.0.0.1', 'Mozilla', '923000001', 'exemplo.ao', '-8.8']) {
    assert.ok(!texto.includes(proibido), proibido);
  }
  assert.equal(m.whatsapp.total, 1);
});

test('negócio sem eventos: zeros e série completa; outros ignorados', () => {
  const m = metricasDoNegocio(
    [ev('neg-2', 'whatsapp', '2026-12-22T08:00:00Z')],
    'neg-1', { agora: AGORA });
  assert.equal(m.business_id, 'neg-1');
  assert.deepEqual(m.whatsapp, { total: 0, ultimos7Dias: 0, ultimos30Dias: 0 });
  assert.deepEqual(m.visualizacao, { total: 0, ultimos7Dias: 0, ultimos30Dias: 0 });
  assert.equal(m.serieDiaria.length, 30);
  assert.deepEqual(agregarMetricas(null, { agora: AGORA }).resumo,
    { validos: 0, invalidos: 0 });
  assert.deepEqual(agregarMetricas(undefined, { agora: AGORA }).porNegocio, {});
});

test('demo: eventos fictícios determinísticos, válidos e agregáveis', () => {
  const eventos = eventosDemoMetricas(['neg-demo-1', 'neg-demo-2'], AGORA);
  assert.ok(eventos.length > 0);
  assert.ok(eventos.every((e) => validarEvento(e, AGORA)));
  const { porNegocio, resumo } = agregarMetricas(eventos, { agora: AGORA });
  assert.equal(resumo.invalidos, 0);
  for (const id of ['neg-demo-1', 'neg-demo-2']) {
    const m = porNegocio[id];
    assert.ok(m.visualizacao.ultimos30Dias > m.whatsapp.ultimos30Dias);
    assert.ok(m.whatsapp.ultimos7Dias > 0);
    // Evento antigo da demo: total maior do que a janela de 30 dias.
    assert.ok(m.whatsapp.total > m.whatsapp.ultimos30Dias);
  }
  assert.deepEqual(eventosDemoMetricas([], AGORA), []);
  assert.deepEqual(eventosDemoMetricas(null, AGORA), []);
});
