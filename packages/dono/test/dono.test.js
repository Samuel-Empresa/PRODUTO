import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_PROIBIDOS_DONO, DONO_DEMO_ID, negociosDoDono, negocioDoDono,
  produtosDoNegocio, produtoDoDono, estadoParaDono, disponibilidadeProduto,
  horarioParaTexto, validarEdicaoNegocio, payloadEdicaoNegocio,
  validarNovoNegocio, payloadNovoNegocio, validarProdutoDono, payloadProduto,
  estadoDemoInicial, demoGuardarNegocio, demoCriarNegocio,
  demoGuardarProduto, demoApagarProduto,
} from '../src/index.js';
import { validarHorario } from '../../registo/src/index.js';

test('isolamento: dono só vê os seus negócios e produtos', () => {
  const estado = estadoDemoInicial();
  const meus = negociosDoDono(estado.negocios, DONO_DEMO_ID);
  assert.equal(meus.length, 2);
  assert.ok(meus.every((n) => n.owner_id === DONO_DEMO_ID));
  assert.equal(negocioDoDono(estado.negocios, DONO_DEMO_ID, 'neg-outro'), null);
  assert.equal(negociosDoDono(estado.negocios, null).length, 0);
  assert.equal(negociosDoDono(estado.negocios, '').length, 0);
  assert.equal(produtosDoNegocio(estado.produtos, 'neg-demo-1').length, 2);
  assert.equal(produtoDoDono(estado.produtos, estado.negocios, DONO_DEMO_ID, 'prod-outro'), null);
  assert.equal(produtoDoDono(estado.produtos, estado.negocios, DONO_DEMO_ID, 'prod-demo-1').id, 'prod-demo-1');
});

test('edição do negócio valida bairro/WhatsApp/horário com erros por campo', () => {
  const ok = validarEdicaoNegocio({
    nome: 'Mercearia Exemplo', bairro: 'Sapú 2', whatsapp: '923 000 001',
    horario: 'Seg–Sáb 08h–20h', descricao: 'Loja de bairro.',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.dados.whatsapp, '+244923000001');
  assert.deepEqual(ok.dados.horario.seg, { abre: '08:00', fecha: '20:00' });
  assert.equal(ok.dados.horario.dom, undefined);

  const mau = validarEdicaoNegocio({
    nome: 'Ab', bairro: '!', whatsapp: '823000001', horario: 'quando der',
  });
  assert.equal(mau.ok, false);
  for (const campo of ['nome', 'bairro', 'whatsapp', 'horario']) {
    assert.ok(mau.erros[campo], campo);
  }
});

test('payload de edição nunca leva campos de moderação (anti-auto-aprovação)', () => {
  const payload = payloadEdicaoNegocio({
    name: 'Novo nome', bairro: 'Viana', whatsapp: '+244923000001',
    status: 'ativo', ativo: true, moderado_por: 'eu', moderado_em: 'agora',
    motivo_recusa: null, is_exemplo: false, owner_id: 'outro', slug: 'hack',
    id: 'neg-outro',
  });
  assert.deepEqual(Object.keys(payload).sort(), ['bairro', 'name', 'whatsapp']);
  for (const campo of CAMPOS_PROIBIDOS_DONO) assert.ok(!(campo in payload), campo);
  assert.ok(!('ativo' in payload) && !('owner_id' in payload) && !('slug' in payload));
});

test('demo: editar negócio próprio não muda status; negócio de outro é recusado', () => {
  const estado = estadoDemoInicial();
  const depois = demoGuardarNegocio(estado, DONO_DEMO_ID, 'neg-demo-2', {
    name: 'Barbearia Nova', bairro: 'Kilamba Kiaxi', whatsapp: '+244923000002',
    status: 'ativo', ativo: true, // tentativa de auto-aprovação: ignorada
  });
  const editado = depois.negocios.find((n) => n.id === 'neg-demo-2');
  assert.equal(editado.name, 'Barbearia Nova');
  assert.equal(editado.status, 'pendente');
  assert.equal(editado.ativo, false);
  assert.throws(
    () => demoGuardarNegocio(estado, DONO_DEMO_ID, 'neg-outro', { name: 'Roubado' }),
    /não é teu/,
  );
});

test('novo negócio do dono nasce pendente e payload sem status/ativo/NIF', () => {
  const estado = estadoDemoInicial();
  const { ok, erros, dados, categoriaId } = validarNovoNegocio({
    nome: 'Padaria do Bairro', categoria: 'alimentar', bairro: 'Cazenga',
    municipio: 'Cazenga', whatsapp: '934 111 222', nif: '5123456789',
    horario: 'todos os dias 06h–21h',
  }, estado.categorias);
  assert.equal(ok, true, JSON.stringify(erros));
  assert.equal(categoriaId, 'cat-alimentar');

  const payload = payloadNovoNegocio(dados, DONO_DEMO_ID, categoriaId);
  assert.equal(payload.owner_id, DONO_DEMO_ID);
  assert.equal(payload.slug, 'padaria-do-bairro');
  for (const campo of ['status', 'ativo', 'is_exemplo', 'nif', 'moderado_por']) {
    assert.ok(!(campo in payload), campo);
  }
  const { estado: depois, negocio } = demoCriarNegocio(
    estado, DONO_DEMO_ID, dados, categoriaId, 'neg-novo');
  assert.equal(negocio.status, 'pendente');
  assert.equal(negocio.ativo, false);
  assert.equal(negociosDoDono(depois.negocios, DONO_DEMO_ID).length, 3);
  // NIF fica nos dados privados, fora do negócio público.
  assert.deepEqual(depois.privados, [{ business_id: 'neg-novo', nif: '5123456789' }]);
  assert.ok(!('nif' in negocio));
  assert.throws(() => payloadNovoNegocio(dados, null, categoriaId), /entrar na conta/);
});

test('produto do dono: preço e categoria obrigatórios, erros por campo', () => {
  const ok = validarProdutoDono({
    nome: 'Arroz 1 kg', preco: '750', stock: '40', categoriaId: 'cat-alimentar',
    descricao: 'Saco de 1 kg', unidade: 'kg',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.dados.precoKz, 750);
  assert.equal(ok.dados.ativo, true);

  const mau = validarProdutoDono({ nome: 'X', preco: '', stock: '-1', categoriaId: '' });
  assert.equal(mau.ok, false);
  for (const campo of ['nome', 'preco', 'stock', 'categoria']) assert.ok(mau.erros[campo], campo);

  const servico = validarProdutoDono({
    nome: 'Corte de cabelo', tipo: 'servico', preco: '2.000',
    categoriaId: 'cat-beleza', disponivel: false,
  });
  assert.equal(servico.ok, true);
  assert.equal(servico.dados.precoKz, 2000);
  assert.equal(servico.dados.stock, null);
  assert.equal(servico.dados.ativo, false);
});

test('payload de produto é lista branca (sem is_exemplo nem campos extra)', () => {
  const payload = payloadProduto({
    nome: 'Arroz', precoKz: 750, stock: 3, categoriaId: 'cat-alimentar',
    is_exemplo: false, status: 'ativo', owner_id: 'outro', id: 'x',
  }, 'neg-demo-1');
  assert.deepEqual(Object.keys(payload).sort(), [
    'ativo', 'business_id', 'category_id', 'description', 'name',
    'price_kz', 'stock', 'tipo', 'unidade',
  ]);
  assert.throws(() => payloadProduto({ nome: 'Arroz' }, null), /Escolhe o negócio/);
});

test('demo CRUD de produtos respeita isolamento', () => {
  let estado = estadoDemoInicial();
  estado = demoGuardarProduto(estado, DONO_DEMO_ID, null, 'neg-demo-1',
    { nome: 'Feijão 1 kg', precoKz: 900, stock: 10, categoriaId: 'cat-alimentar' }, 'prod-novo');
  assert.equal(produtosDoNegocio(estado.produtos, 'neg-demo-1').length, 3);

  estado = demoGuardarProduto(estado, DONO_DEMO_ID, 'prod-novo', 'neg-demo-1',
    { nome: 'Feijão 1 kg', precoKz: 850, stock: 9, categoriaId: 'cat-alimentar' });
  assert.equal(estado.produtos.find((p) => p.id === 'prod-novo').price_kz, 850);

  // Criar/editar/apagar no negócio ou produto de outro dono: recusado.
  assert.throws(() => demoGuardarProduto(estado, DONO_DEMO_ID, null, 'neg-outro',
    { nome: 'X', precoKz: 1, categoriaId: 'cat-outra' }, 'prod-x'), /não é teu/);
  assert.throws(() => demoGuardarProduto(estado, DONO_DEMO_ID, 'prod-outro', 'neg-demo-1',
    { nome: 'X', precoKz: 1, categoriaId: 'cat-outra' }), /não é teu/);
  assert.throws(() => demoApagarProduto(estado, DONO_DEMO_ID, 'prod-outro'), /não é teu/);

  estado = demoApagarProduto(estado, DONO_DEMO_ID, 'prod-novo');
  assert.equal(produtosDoNegocio(estado.produtos, 'neg-demo-1').length, 2);
});

test('disponibilidade e estado para o dono em português simples', () => {
  assert.equal(disponibilidadeProduto({ ativo: true, stock: 5 }).chave, 'disponivel');
  assert.equal(disponibilidadeProduto({ ativo: true, stock: 0 }).chave, 'esgotado');
  assert.equal(disponibilidadeProduto({ ativo: true, stock: null }).chave, 'disponivel');
  assert.equal(disponibilidadeProduto({ ativo: false, stock: 5 }).chave, 'oculto');
  assert.equal(estadoParaDono('pendente').rotulo, 'Em análise');
  assert.equal(estadoParaDono('ativo').rotulo, 'Visível nas buscas');
  assert.ok(estadoParaDono('recusado').explicacao.length > 0);
});

test('horário jsonb volta a texto editável e faz round-trip', () => {
  const estado = estadoDemoInicial();
  const texto = horarioParaTexto(estado.negocios[0].horario);
  assert.equal(texto, 'Seg–Sáb 08h–20h');
  assert.deepEqual(validarHorario(texto).normalizado, estado.negocios[0].horario);
  assert.equal(horarioParaTexto({}), '');
  assert.equal(horarioParaTexto(null), '');
  const todos = validarHorario('todos os dias 07h–22h').normalizado;
  assert.equal(horarioParaTexto(todos), 'todos os dias 07h–22h');
  assert.equal(horarioParaTexto(validarHorario('24h').normalizado), '24h');
});
