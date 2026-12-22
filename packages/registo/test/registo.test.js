import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarNif, mascaraNif, normalizarWhatsapp, validarPrecoKz,
  formatarPrecoKz, validarHorario, validarMunicipio, validarBairro,
  gerarSlug, validarRegisto, validarProduto, transicaoEstado,
} from '../src/index.js';

test('NIF singular 9 dígitos e empresa 10 dígitos começado por 5', () => {
  assert.equal(validarNif('123456789').ok, true);
  assert.equal(validarNif('5123456789').tipo, 'empresa');
  assert.equal(validarNif('5123 456 789').normalizado, '5123456789');
  assert.equal(validarNif('').vazio, true);
  assert.equal(validarNif('12345').ok, false);
  assert.equal(validarNif('4123456789').ok, false);
  assert.equal(validarNif('12345678a').ok, false);
  assert.equal(mascaraNif('5123456789'), '*****89');
});

test('WhatsApp Angola normaliza para +244 9xx xxx xxx', () => {
  for (const entrada of ['923456789', '923 456 789', '+244923456789',
    '+244 923 456 789', '244923456789', '00244923456789']) {
    const r = normalizarWhatsapp(entrada);
    assert.equal(r.ok, true, entrada);
    assert.equal(r.normalizado, '+244923456789');
    assert.equal(r.exibicao, '+244 923 456 789');
  }
  assert.equal(normalizarWhatsapp('823456789').ok, false); // não começa por 9
  assert.equal(normalizarWhatsapp('92345678').ok, false); // 8 dígitos (regex antiga da doc)
  assert.equal(normalizarWhatsapp('+351912345678').ok, false); // Portugal
  assert.equal(normalizarWhatsapp('').ok, false);
});

test('Preço KZ: formatos PT, limites e decimais', () => {
  assert.equal(validarPrecoKz('750').normalizado, 750);
  assert.equal(validarPrecoKz('750 Kz').normalizado, 750);
  assert.equal(validarPrecoKz('1.500').normalizado, 1500);
  assert.equal(validarPrecoKz('1.500,50').normalizado, 1500.5);
  assert.equal(validarPrecoKz('1500.50').normalizado, 1500.5);
  assert.equal(validarPrecoKz(750).normalizado, 750);
  assert.equal(validarPrecoKz('0').ok, false);
  assert.equal(validarPrecoKz('-100').ok, false);
  assert.equal(validarPrecoKz('10,999').ok, false);
  assert.equal(validarPrecoKz('abc').ok, false);
  assert.equal(validarPrecoKz('999999999').ok, false);
  assert.equal(formatarPrecoKz(1500.5), '1.500,50 Kz');
  assert.equal(formatarPrecoKz(750), '750 Kz');
});

test('Horário: intervalos, todos os dias, 24h, fechado, inválidos', () => {
  const r = validarHorario('Seg–Sáb 08h–20h');
  assert.equal(r.ok, true);
  assert.deepEqual(r.normalizado.seg, { abre: '08:00', fecha: '20:00' });
  assert.equal(r.normalizado.dom, undefined);
  assert.deepEqual(validarHorario('seg a sex 8:00-17:30').normalizado.sex,
    { abre: '08:00', fecha: '17:30' });
  assert.equal(Object.keys(validarHorario('todos os dias 07h-22h').normalizado).length, 7);
  assert.deepEqual(validarHorario('24h').normalizado.dom, { abre: '00:00', fecha: '24:00' });
  assert.equal(validarHorario('Seg-Dom 08h-20h, Dom fechado').normalizado.dom, undefined);
  assert.deepEqual(validarHorario('Seg 08h-00h').normalizado.seg, { abre: '08:00', fecha: '24:00' });
  assert.equal(validarHorario('').vazio, true);
  assert.equal(validarHorario('quando der').ok, false);
  assert.equal(validarHorario('Seg 20h-08h').ok, false); // fecha antes de abrir
  assert.equal(validarHorario('Sex-Seg 08h-20h').ok, false); // intervalo ao contrário
  assert.equal(validarHorario('Seg 25h-26h').ok, false);
});

test('Município de Luanda e bairro', () => {
  assert.equal(validarMunicipio('kilamba kiaxi').normalizado, 'Kilamba Kiaxi');
  assert.equal(validarMunicipio('Icolo e Bengo').normalizado, 'Ícolo e Bengo');
  assert.equal(validarMunicipio('Huambo').ok, false);
  assert.equal(validarMunicipio('').ok, false);
  assert.equal(validarBairro('Sapú 2').normalizado, 'Sapú 2');
  assert.equal(validarBairro('').ok, false);
  assert.equal(validarBairro('Bairro!@#').ok, false);
});

test('Slug sem acentos', () => {
  assert.equal(gerarSlug('Loja da Mãe Zé — Sapú'), 'loja-da-mae-ze-sapu');
});

const registoValido = {
  nome: 'Mercearia Exemplo', categoria: 'alimentar', bairro: 'Sapú 2',
  municipio: 'Kilamba Kiaxi', whatsapp: '923 456 789',
  nif: '5123456789', horario: 'Seg–Sáb 08h–20h',
  produto: 'Arroz branco 1 kg', preco: '750',
};

test('Registo válido entra pendente e inativo', () => {
  const r = validarRegisto(registoValido);
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.dados.status, 'pendente');
  assert.equal(r.dados.ativo, false);
  assert.equal(r.dados.whatsapp, '+244923456789');
  assert.equal(r.dados.produtoPrincipal.precoKz, 750);
  assert.equal(r.dados.slug, 'mercearia-exemplo');
});

test('Registo sem campos obrigatórios devolve erro por campo', () => {
  const r = validarRegisto({});
  assert.equal(r.ok, false);
  for (const campo of ['nome', 'categoria', 'bairro', 'municipio', 'whatsapp']) {
    assert.ok(r.erros[campo], campo);
  }
  assert.equal(r.erros.nif, undefined); // opcional
  assert.equal(r.erros.horario, undefined); // opcional
});

test('Produto e preço andam juntos', () => {
  assert.ok(validarRegisto({ ...registoValido, preco: '' }).erros.preco);
  assert.ok(validarRegisto({ ...registoValido, produto: '' }).erros.produto);
  const semProduto = validarRegisto({ ...registoValido, produto: '', preco: '' });
  assert.equal(semProduto.ok, true);
});

test('Categoria pelo nome exibido também aceita', () => {
  const r = validarRegisto({ ...registoValido, categoria: 'Telemóveis e electrónica' });
  assert.equal(r.dados.categoria, 'telemoveis-electronica');
});

test('Produto isolado (admin)', () => {
  assert.equal(validarProduto({ nome: 'Corte de cabelo', tipo: 'servico', preco: '2.000' }).ok, true);
  assert.equal(validarProduto({ nome: '', preco: '-1', stock: '1.5' }).ok, false);
});

test('Fluxo pendente→ativo e transições inválidas', () => {
  assert.deepEqual(transicaoEstado('pendente', 'aprovar'), { ok: true, estado: 'ativo' });
  assert.equal(transicaoEstado('pendente', 'recusar').estado, 'recusado');
  assert.equal(transicaoEstado('ativo', 'suspender').estado, 'suspenso');
  assert.equal(transicaoEstado('suspenso', 'reativar').estado, 'ativo');
  assert.equal(transicaoEstado('recusado', 'reavaliar').estado, 'pendente');
  assert.equal(transicaoEstado('pendente', 'suspender').ok, false);
  assert.equal(transicaoEstado('ativo', 'aprovar').ok, false);
});
