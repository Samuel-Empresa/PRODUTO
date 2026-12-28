import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_PROIBIDOS_DONO, DONO_DEMO_ID, negociosDoDono, negocioDoDono,
  produtosDoNegocio, produtoDoDono, estadoParaDono, disponibilidadeProduto,
  horarioParaTexto, coordenadasParaTexto, validarEdicaoNegocio, payloadEdicaoNegocio,
  validarNovoNegocio, payloadNovoNegocio, validarProdutoDono, payloadProduto,
  estadoDemoInicial, demoGuardarNegocio, demoCriarNegocio,
  demoGuardarProduto, demoApagarProduto,
  ESCRITA_GERENTE_PERMITIDA, bloquearEscritaGerente, linkPedirAlteracao,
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

test('gerente só visualiza: escrita demo bloqueada (negócio próprio ou de outro)', () => {
  const estado = estadoDemoInicial();
  assert.equal(ESCRITA_GERENTE_PERMITIDA, false);
  assert.throws(() => bloquearEscritaGerente(), /só para visualizar/);
  assert.throws(
    () => demoGuardarNegocio(estado, DONO_DEMO_ID, 'neg-demo-2', { name: 'Barbearia Nova' }),
    /só para visualizar/,
  );
  assert.throws(
    () => demoCriarNegocio(estado, DONO_DEMO_ID, {}, null, 'x'),
    /só para visualizar/,
  );
});

test('payload de novo negócio sem status/ativo/NIF (nasce pendente no servidor)', () => {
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
  // Gerente não cria negócio nesta área (só visualiza); o payload acima
  // é o que a equipa/registo usa e nasce pendente pelo trigger.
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
    'ativo', 'business_id', 'category_id', 'condicoes', 'description',
    'name', 'price_kz', 'stock', 'tipo', 'unidade',
  ]);
  assert.throws(() => payloadProduto({ nome: 'Arroz' }, null), /Escolhe o negócio/);
});

test('gerente só visualiza: criar/editar/apagar produto bloqueado', () => {
  const estado = estadoDemoInicial();
  assert.throws(() => demoGuardarProduto(estado, DONO_DEMO_ID, null, 'neg-demo-1',
    { nome: 'Feijão 1 kg', precoKz: 900, categoriaId: 'cat-alimentar' }, 'prod-novo'),
    /só para visualizar/);
  assert.throws(() => demoGuardarProduto(estado, DONO_DEMO_ID, 'prod-demo-1', 'neg-demo-1',
    { nome: 'X', precoKz: 1, categoriaId: 'cat-alimentar' }), /só para visualizar/);
  assert.throws(() => demoApagarProduto(estado, DONO_DEMO_ID, 'prod-demo-1'),
    /só para visualizar/);
  // Nada mudou no estado demo.
  assert.equal(produtosDoNegocio(estado.produtos, 'neg-demo-1').length, 2);
});

test('pedir alteração: link WhatsApp só com número de apoio válido', () => {
  const link = linkPedirAlteracao({
    numeroApoio: '+244 923 000 999', negocioNome: 'Mercearia Exemplo',
    assunto: 'mudar o preço do arroz para 800 Kz',
  });
  assert.ok(link.startsWith('https://wa.me/244923000999?text='));
  assert.ok(decodeURIComponent(link).includes('Mercearia Exemplo'));
  assert.ok(decodeURIComponent(link).includes('800 Kz'));
  // Sem número configurado ou inválido: null (UI mostra placeholder).
  assert.equal(linkPedirAlteracao({ negocioNome: 'X' }), null);
  assert.equal(linkPedirAlteracao({ numeroApoio: '' }), null);
  assert.equal(linkPedirAlteracao({ numeroApoio: '12345' }), null);
  assert.equal(linkPedirAlteracao({ numeroApoio: '+244 823 000 999' }), null);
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

test('município: registo guarda, edição valida, payload leva (migração 0006)', () => {
  // Antes: município era obrigatório e validado no registo, mas caía
  // fora do payload e nem coluna tinha — busca por zona nunca achava
  // negócios reais.
  const estado = estadoDemoInicial();
  const { ok, dados, categoriaId } = validarNovoNegocio({
    nome: 'Loja da Zona', categoria: 'alimentar', bairro: 'Sapú 2',
    municipio: 'kilamba kiaxi', whatsapp: '934 111 222',
  }, estado.categorias);
  assert.equal(ok, true);
  const payload = payloadNovoNegocio(dados, DONO_DEMO_ID, categoriaId);
  assert.equal(payload.municipio, 'Kilamba Kiaxi'); // normalizado
  // (Gerente não cria: payload é para a equipa/registo usar.)

  // Edição: município válido normaliza e passa na lista branca;
  // inválido dá erro por campo; vazio = ainda por indicar (null),
  // sem bloquear a edição de negócios antigos.
  const edicao = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana',
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(edicao.ok, true, JSON.stringify(edicao.erros));
  assert.equal(payloadEdicaoNegocio(edicao.dados).municipio, 'Viana');

  const mau = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'Lisboa',
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(mau.ok, false);
  assert.ok(mau.erros.municipio);

  const vazio = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: '',
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(vazio.ok, true, JSON.stringify(vazio.erros));
  assert.equal(vazio.dados.municipio, null);
});

test('endereço do negócio: dono indica a rua, página pública já a mostrava', () => {
  // A web pública lia businesses.endereco (detalhe + JSON-LD), mas não
  // havia coluna (migração 0007) nem campo no dono: negócio real nunca
  // mostrava a rua. Edição guarda normalizado e passa na lista branca;
  // vazio = por indicar (null); demasiado longo dá erro por campo.
  const edicao = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana',
    endereco: '  Rua 12,   junto ao mercado  ',
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(edicao.ok, true, JSON.stringify(edicao.erros));
  assert.equal(payloadEdicaoNegocio(edicao.dados).endereco, 'Rua 12, junto ao mercado');

  const vazio = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana', endereco: '',
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(vazio.ok, true, JSON.stringify(vazio.erros));
  assert.equal(vazio.dados.endereco, null);

  const longo = validarEdicaoNegocio({
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana',
    endereco: 'R'.repeat(161),
    whatsapp: '934 111 222', horario: '',
  });
  assert.equal(longo.ok, false);
  assert.ok(longo.erros.endereco);
});

test('localização no mapa: dono cola link/coordenadas, distância passa a existir', () => {
  // A web já usava latitude/longitude (distância, localização exacta,
  // JSON-LD) e as colunas existem desde 0001, mas o dono não tinha como
  // as indicar. Aceita link do Google Maps ou coordenadas coladas;
  // vazio = por indicar; fora de Angola ou ilegível dá erro por campo.
  const base = {
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana',
    whatsapp: '934 111 222', horario: '',
  };
  const link = validarEdicaoNegocio({
    ...base,
    localizacaoMapa: 'https://www.google.com/maps/place/Loja/@-8.8383,13.2344,17z/data=!3d-8.8383!4d13.2344',
  });
  assert.equal(link.ok, true, JSON.stringify(link.erros));
  const payload = payloadEdicaoNegocio(link.dados);
  assert.equal(payload.latitude, -8.8383);
  assert.equal(payload.longitude, 13.2344);

  const coords = validarEdicaoNegocio({ ...base, localizacaoMapa: '-8.92, 13.30' });
  assert.equal(coords.ok, true, JSON.stringify(coords.erros));
  assert.equal(coords.dados.latitude, -8.92);

  const vazio = validarEdicaoNegocio({ ...base, localizacaoMapa: '' });
  assert.equal(vazio.ok, true, JSON.stringify(vazio.erros));
  assert.equal(vazio.dados.latitude, null);
  assert.equal(vazio.dados.longitude, null);

  // Sem o campo na entrada, a edição não toca nas coordenadas guardadas.
  const semCampo = validarEdicaoNegocio(base);
  assert.equal('latitude' in semCampo.dados, false);

  const fora = validarEdicaoNegocio({ ...base, localizacaoMapa: '38.7223, -9.1393' });
  assert.equal(fora.ok, false);
  assert.ok(fora.erros.localizacaoMapa);

  const ilegivel = validarEdicaoNegocio({ ...base, localizacaoMapa: 'junto ao mercado' });
  assert.equal(ilegivel.ok, false);
  assert.ok(ilegivel.erros.localizacaoMapa);

  assert.equal(coordenadasParaTexto({ latitude: -8.92, longitude: 13.3 }), '-8.92, 13.3');
  assert.equal(coordenadasParaTexto({}), '');
});

test('termos/livro e condições do produto: últimos campos públicos do dono', () => {
  // Colunas desde 0001 (termos_url, livro_reclamacoes_url,
  // products.condicoes) sem campo no dono nem saída pública.
  const base = {
    nome: 'Loja da Zona', bairro: 'Sapú 2', municipio: 'viana',
    whatsapp: '934 111 222', horario: '',
  };
  const edicao = validarEdicaoNegocio({
    ...base,
    termosUrl: 'https://exemplo.ao/termos',
    livroReclamacoesUrl: 'https://exemplo.ao/reclamacoes',
  });
  assert.equal(edicao.ok, true, JSON.stringify(edicao.erros));
  const payload = payloadEdicaoNegocio(edicao.dados);
  assert.equal(payload.termos_url, 'https://exemplo.ao/termos');
  assert.equal(payload.livro_reclamacoes_url, 'https://exemplo.ao/reclamacoes');

  const vazio = validarEdicaoNegocio({ ...base, termosUrl: '', livroReclamacoesUrl: '' });
  assert.equal(vazio.ok, true, JSON.stringify(vazio.erros));
  assert.equal(vazio.dados.termos_url, null);
  assert.equal(vazio.dados.livro_reclamacoes_url, null);

  const mau = validarEdicaoNegocio({ ...base, termosUrl: 'javascript:alert(1)' });
  assert.equal(mau.ok, false);
  assert.ok(mau.erros.termosUrl);

  const produto = validarProdutoDono({
    nome: 'Arroz 1 kg', tipo: 'produto', preco: '750', categoriaId: 'cat-alimentar',
    descricao: 'Saco de 1 kg', condicoes: 'Troca em 7 dias com fatura',
  });
  assert.equal(produto.ok, true, JSON.stringify(produto.erros));
  assert.equal(payloadProduto(produto.dados, 'neg-1').condicoes, 'Troca em 7 dias com fatura');
  assert.equal(payloadProduto(produto.dados, 'neg-1').description, 'Saco de 1 kg');
});
