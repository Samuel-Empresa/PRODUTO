import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS_EMAIL, renderizarEmail, criarMensagemOutbox, processarOutbox,
  minutosBackoff, criarProvedorLog, criarProvedorNaoConfigurado,
  emailValido, dadosDemoEmails, formatarDataLuanda,
} from '../src/index.js';

const AGORA = new Date('2026-12-28T10:00:00Z');

test('todos os templates renderizam PT com assunto/texto/html', () => {
  const dados = {
    nomeDono: 'Ana', nomeNegocio: 'Loja Exemplo', motivo: 'Falta o bairro.',
    planoNome: 'Destaque', valorKz: 5000, referencia: 'PROD-1',
    validoAte: '2027-01-20T00:00:00Z', diasRestantes: 5,
    instrucoes: 'Paga por Multicaixa Express.',
  };
  for (const tipo of TIPOS_EMAIL) {
    const r = renderizarEmail(tipo, dados);
    assert.equal(r.ok, true, tipo);
    assert.ok(r.assunto.length > 5, tipo);
    assert.match(r.texto, /Equipa PRODUTO/);
    assert.match(r.html, /<p>/);
  }
});

test('lista branca: NIF/telefone extra nunca chegam ao e-mail; HTML escapado', () => {
  const r = renderizarEmail('negocio_aprovado', {
    nomeNegocio: '<script>alert(1)</script>', nif: '5001234567', telefone: '+244923000000',
  });
  assert.equal(r.ok, true);
  assert.ok(!r.texto.includes('5001234567'));
  assert.ok(!r.html.includes('<script>'));
  assert.match(r.html, /&lt;script&gt;/);
});

test('campos obrigatórios e template desconhecido recusados', () => {
  assert.equal(renderizarEmail('negocio_aprovado', {}).ok, false);
  assert.equal(renderizarEmail('nao_existe', { nomeNegocio: 'X' }).ok, false);
  assert.equal(emailValido('dono@exemplo.ao'), true);
  assert.equal(emailValido('sem-arroba'), false);
});

test('outbox: chave de idempotência estável por facto', () => {
  const a = criarMensagemOutbox({
    tipo: 'pagamento_confirmado', para: 'Dono@Exemplo.ao', agora: AGORA,
    dados: { nomeNegocio: 'Loja', referencia: 'PROD-9', valorKz: 5000 },
  });
  const b = criarMensagemOutbox({
    tipo: 'pagamento_confirmado', para: 'dono@exemplo.ao', agora: AGORA,
    dados: { nomeNegocio: 'Loja', referencia: 'PROD-9', valorKz: 5000 },
  });
  assert.equal(a.ok, true);
  assert.equal(a.mensagem.chave_idempotencia, b.mensagem.chave_idempotencia);
  assert.equal(a.mensagem.estado, 'pendente');
  assert.equal(criarMensagemOutbox({ tipo: 'boas_vindas_dono', para: 'x', dados: { nomeNegocio: 'L' } }).ok, false);
});

test('processar outbox: envia devidas, ignora futuras/enviadas, modo log não envia rede', async () => {
  const provedor = criarProvedorLog();
  const { mensagem } = criarMensagemOutbox({
    tipo: 'boas_vindas_dono', para: 'dono@exemplo.ao', agora: AGORA,
    dados: { nomeNegocio: 'Loja Exemplo' },
  });
  const futura = { ...mensagem, proxima_tentativa_em: '2027-01-01T00:00:00Z' };
  const r = await processarOutbox([mensagem, futura], provedor, { agora: AGORA });
  assert.equal(r.ok, true);
  assert.equal(r.resumo.enviados, 1);
  assert.equal(r.resumo.ignorados, 1);
  assert.equal(r.mensagens[0].estado, 'enviado');
  assert.equal(provedor.enviados.length, 1);
  assert.equal(mensagem.estado, 'pendente'); // entrada não mutada
});

test('falha do provedor: backoff e falhado ao fim das tentativas', async () => {
  assert.equal(minutosBackoff(1), 5);
  assert.equal(minutosBackoff(2), 10);
  assert.equal(minutosBackoff(20), 360);
  const { mensagem } = criarMensagemOutbox({
    tipo: 'boas_vindas_dono', para: 'dono@exemplo.ao', agora: AGORA,
    dados: { nomeNegocio: 'Loja' },
  });
  const r1 = await processarOutbox([mensagem], criarProvedorNaoConfigurado('resend'), { agora: AGORA });
  assert.equal(r1.resumo.reagendados, 1);
  assert.match(r1.mensagens[0].ultimo_erro, /não configurado/);
  assert.ok(new Date(r1.mensagens[0].proxima_tentativa_em) > AGORA);
  const quase = { ...mensagem, tentativas: 4 };
  const r2 = await processarOutbox([quase], criarProvedorNaoConfigurado(), { agora: AGORA, maxTentativas: 5 });
  assert.equal(r2.mensagens[0].estado, 'falhado');
  assert.equal((await processarOutbox([mensagem], null)).ok, false);
});

test('data Luanda legível e demo marcada fictícia', () => {
  assert.match(formatarDataLuanda('2027-01-20T00:00:00Z'), /20 de janeiro de 2027/);
  const demo = dadosDemoEmails(AGORA);
  assert.equal(demo.length, 4);
  assert.ok(demo.every((m) => m.is_exemplo));
});
