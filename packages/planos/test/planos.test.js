import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANOS, obterPlano, estadoEfetivo, entitlementsDe, temAcessoPago,
  podeAdicionarProduto, podeAdicionarFoto, diasRestantes, aExpirarEm,
  gerarReferencia, criarSubscricaoPendente, confirmarPagamento,
  recusarPagamento, cancelarSubscricao, expirarSubscricao,
  aplicarEventoProvedor, instrucoesPagamentoManual, formatarKz,
  resumoPlanos, dadosDemoPlanos, pode, METODOS_PAGAMENTO,
} from '../src/index.js';

const AGORA = new Date('2026-12-28T10:00:00Z');
const dia = (n) => new Date(AGORA.getTime() + n * 86400000).toISOString();
const subAtiva = (extra = {}) => ({
  business_id: 'neg-1', plano_id: 'destaque', estado: 'ativa',
  periodo_inicio: dia(-10), periodo_fim: dia(20), cancela_no_fim: false, ...extra,
});

test('planos: grátis é base, pagos sem preço inventado', () => {
  assert.equal(obterPlano('gratis').precoMensalKz, 0);
  assert.equal(obterPlano('destaque').precoMensalKz, null);
  assert.equal(obterPlano('inexistente').id, 'gratis');
  assert.ok(PLANOS.find((p) => p.id === 'ia-pro').entitlements.iaPro);
});

test('estado efetivo: ativa fora do período expira; cancelada no fim mantém acesso', () => {
  assert.equal(estadoEfetivo(subAtiva(), AGORA), 'ativa');
  assert.equal(estadoEfetivo(subAtiva({ periodo_fim: dia(-1) }), AGORA), 'expirada');
  assert.equal(estadoEfetivo(subAtiva({ estado: 'cancelada', cancela_no_fim: true }), AGORA), 'ativa');
  assert.equal(estadoEfetivo(subAtiva({ estado: 'cancelada', cancela_no_fim: false }), AGORA), 'cancelada');
  assert.equal(estadoEfetivo({ estado: 'pendente_pagamento' }, AGORA), 'pendente_pagamento');
  assert.equal(estadoEfetivo(null, AGORA), null);
});

test('entitlements: pago só com ativa; senão cai para grátis (nunca sem catálogo)', () => {
  assert.equal(entitlementsDe(subAtiva(), AGORA).nivelDestaque, 1);
  assert.equal(entitlementsDe(subAtiva({ estado: 'pendente_pagamento' }), AGORA).nivelDestaque, 0);
  assert.equal(entitlementsDe(subAtiva({ periodo_fim: dia(-2) }), AGORA).maxProdutos, 20);
  assert.equal(entitlementsDe(null, AGORA).maxProdutos, 20);
  assert.equal(temAcessoPago(subAtiva({ plano_id: 'gratis' }), AGORA), false);
  assert.equal(podeAdicionarProduto(entitlementsDe(subAtiva(), AGORA), 99), true);
  assert.equal(podeAdicionarProduto(entitlementsDe(subAtiva(), AGORA), 100), false);
  const iaPro = entitlementsDe(subAtiva({ plano_id: 'ia-pro' }), AGORA);
  assert.equal(podeAdicionarFoto(iaPro, 10000), true); // sem limite
});

test('dias restantes e aviso de expiração', () => {
  assert.equal(diasRestantes(subAtiva(), AGORA), 20);
  assert.equal(aExpirarEm(subAtiva({ periodo_fim: dia(5) }), 7, AGORA), true);
  assert.equal(aExpirarEm(subAtiva(), 7, AGORA), false);
  assert.equal(diasRestantes({ periodo_fim: null }, AGORA), null);
});

test('referência legível e determinística com sufixo injetado', () => {
  assert.equal(gerarReferencia(AGORA, 'abc123'), 'PROD-20261228-ABC123');
  assert.match(gerarReferencia(AGORA), /^PROD-20261228-[A-Z0-9]{6}$/);
});

test('criar pendente: exige plano pago, método conhecido e preço definido', () => {
  const semPreco = criarSubscricaoPendente({ businessId: 'neg-1', planoId: 'destaque', agora: AGORA });
  assert.equal(semPreco.ok, false);
  assert.match(semPreco.erro, /Preço/);
  assert.equal(criarSubscricaoPendente({ businessId: 'neg-1', planoId: 'gratis', valorKz: 1 }).ok, false);
  assert.equal(criarSubscricaoPendente({ businessId: 'neg-1', planoId: 'destaque', valorKz: 5000, metodo: 'x' }).ok, false);
  const r = criarSubscricaoPendente({
    businessId: 'neg-1', planoId: 'destaque', valorKz: 5000, agora: AGORA, sufixoReferencia: 'TESTE1',
  });
  assert.equal(r.ok, true);
  assert.equal(r.subscricao.estado, 'pendente_pagamento');
  assert.equal(r.pagamento.estado, 'pendente');
  assert.equal(r.pagamento.referencia, 'PROD-20261228-TESTE1');
  assert.equal(r.pagamento.moeda, 'AOA');
});

test('confirmar pagamento ativa 30 dias e é idempotente', () => {
  const { subscricao, pagamento } = criarSubscricaoPendente({
    businessId: 'neg-1', planoId: 'destaque', valorKz: 5000, agora: AGORA,
  });
  const r = confirmarPagamento({ subscricao, pagamento, agora: AGORA, confirmadoPor: 'admin-1' });
  assert.equal(r.ok, true);
  assert.equal(r.subscricao.estado, 'ativa');
  assert.equal(r.subscricao.periodo_fim, dia(30));
  assert.equal(r.pagamento.confirmado_por, 'admin-1');
  const outra = confirmarPagamento({ subscricao: r.subscricao, pagamento: r.pagamento, agora: AGORA });
  assert.equal(outra.jaConfirmado, true);
  assert.equal(outra.subscricao.periodo_fim, dia(30)); // não estende outra vez
});

test('renovação soma ao fim atual sem roubar dias pagos', () => {
  const pagamento = { valor_kz: 5000, estado: 'pendente', referencia: 'PROD-X' };
  const r = confirmarPagamento({ subscricao: subAtiva(), pagamento, agora: AGORA });
  assert.equal(r.subscricao.periodo_fim, dia(50)); // 20 restantes + 30
  assert.equal(r.subscricao.periodo_inicio, dia(-10));
});

test('recusar/cancelar/expirar com transições inválidas recusadas', () => {
  assert.equal(recusarPagamento({ pagamento: { estado: 'pendente' } }).ok, true);
  assert.equal(recusarPagamento({ pagamento: { estado: 'confirmado' } }).ok, false);
  const cancelada = cancelarSubscricao(subAtiva());
  assert.equal(cancelada.subscricao.cancela_no_fim, true);
  assert.equal(estadoEfetivo(cancelada.subscricao, AGORA), 'ativa');
  assert.equal(cancelarSubscricao({ estado: 'expirada' }).ok, false);
  assert.equal(expirarSubscricao(subAtiva({ periodo_fim: dia(-1) }), AGORA).ok, true);
  assert.equal(expirarSubscricao(subAtiva(), AGORA).ok, false);
});

test('evento de provedor: idempotente por id, tipos desconhecidos fora', () => {
  const { subscricao, pagamento } = criarSubscricaoPendente({
    businessId: 'neg-1', planoId: 'ia-pro', valorKz: 12000, agora: AGORA,
  });
  const evento = { id: 'evt-1', tipo: 'pagamento.confirmado', provedor: 'multicaixa_gpo' };
  const r = aplicarEventoProvedor({ evento, subscricao, pagamento, agora: AGORA });
  assert.equal(r.ok, true);
  assert.equal(r.subscricao.estado, 'ativa');
  const dup = aplicarEventoProvedor({
    evento, subscricao: r.subscricao, pagamento: r.pagamento, idsProcessados: r.idsProcessados, agora: AGORA,
  });
  assert.equal(dup.duplicado, true);
  assert.equal(dup.subscricao.periodo_fim, r.subscricao.periodo_fim);
  assert.equal(aplicarEventoProvedor({ evento: { id: 'x', tipo: 'outro' }, subscricao, pagamento }).ok, false);
});

test('instruções manuais PT com referência e destino por definir', () => {
  const texto = instrucoesPagamentoManual(
    { valor_kz: 5000, metodo: 'manual_multicaixa', referencia: 'PROD-1' }, {},
  );
  assert.match(texto, /5 000 Kz/);
  assert.match(texto, /PROD-1/);
  assert.match(texto, /por definir/);
  assert.equal(formatarKz(12000), '12 000 Kz');
});

test('métodos: manual disponível agora, Stripe/Polar/GPO futuros', () => {
  const por = Object.fromEntries(METODOS_PAGAMENTO.map((m) => [m.id, m]));
  assert.equal(por.manual_multicaixa.disponivelAgora, true);
  assert.equal(por.manual_transferencia.disponivelAgora, true);
  assert.equal(por.stripe.disponivelAgora, false);
  assert.equal(por.multicaixa_gpo.automatico, true);
});

test('resumo do admin e dados demo coerentes', () => {
  const demo = dadosDemoPlanos(AGORA);
  const resumo = resumoPlanos(demo.subscricoes, demo.pagamentos, AGORA);
  assert.equal(resumo.porEstado.ativa, 2);
  assert.equal(resumo.porEstado.pendente_pagamento, 1);
  assert.equal(resumo.porEstado.expirada, 1);
  assert.equal(resumo.aExpirar7Dias, 1);
  assert.equal(resumo.pagamentosPendentes, 1);
  assert.equal(resumo.receitaConfirmadaKz, 17000);
  assert.ok(demo.planos.every((p) => p.id === 'gratis' || p.precoDemo));
});

test('papéis: moderador não confirma pagamentos nem gere planos', () => {
  assert.equal(pode('admin', 'confirmar_pagamentos'), true);
  assert.equal(pode('moderador', 'confirmar_pagamentos'), false);
  assert.equal(pode('moderador', 'gerir_planos'), false);
  assert.equal(pode('moderador', 'ver_moderacao'), true);
  assert.equal(pode('dono', 'ver_propria_subscricao'), true);
  assert.equal(pode('dono', 'gerir_utilizadores'), false);
  assert.equal(pode('desconhecido', 'gerir_planos'), false);
});
