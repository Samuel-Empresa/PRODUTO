// @produto/dono — lógica da área do gerente do negócio (SÓ VISUALIZAÇÃO).
//
// Modelo confirmado por Samuel em 2026-12-28: quem gere a plataforma é a
// equipa interna no Payload (GUI); o gerente apenas visualiza o seu
// negócio/produtos/estado/métricas e pede alterações à equipa (WhatsApp).
// Por isso a escrita do gerente está bloqueada aqui na lógica (não só na
// UI) — ver bloquearEscritaGerente. As funções de validação/payload
// continuam para a equipa/registo reutilizar, com lista branca.
//
// Regras de segurança (defesa em profundidade; a imposição real é a RLS
// + trigger das migrações 0001–0003 no Supabase):
//  - O gerente só vê negócios com owner_id = o seu uid.
//  - Nenhum payload do dono leva campos de moderação (status, ativo do
//    negócio, moderado_por/em, motivo_recusa, is_exemplo, owner_id de
//    outro): são removidos aqui por lista branca, e o trigger
//    proteger_moderacao() volta a forçar no servidor.
//  - Produto só é gerido se pertencer a um negócio do dono.
//
// Import relativo (não '@produto/registo') para os testes da raiz
// correrem em Node sem npm install prévio em cada package.
import {
  validarBairro, validarMunicipio, normalizarWhatsapp, validarHorario,
  validarProduto, validarRegisto, gerarSlug,
} from '../../registo/src/index.js';

// Campos que o dono NUNCA pode definir (moderação/identidade).
export const CAMPOS_PROIBIDOS_DONO = [
  'status', 'moderado_por', 'moderado_em', 'motivo_recusa',
  'is_exemplo', 'created_at', 'updated_at',
];

// ---------- Gerente só visualiza (escrita bloqueada) ----------
export const ESCRITA_GERENTE_PERMITIDA = false;
export function bloquearEscritaGerente() {
  throw new Error(
    'A área do gerente é só para visualizar. Para alterar dados, usa "Pedir alteração" e a equipa trata disso.',
  );
}

/**
 * Link "Pedir alteração" por WhatsApp para o número de apoio da equipa.
 * Sem número configurado (ou inválido) devolve null — nunca inventa número;
 * a UI mostra placeholder claro. Número aceite: telemóvel angolano 9xx,
 * com ou sem indicativo 244.
 */
export function linkPedirAlteracao({ numeroApoio, negocioNome, assunto } = {}) {
  const digitos = String(numeroApoio ?? '').replace(/\D/g, '');
  const nacional = digitos.startsWith('244') ? digitos.slice(3) : digitos;
  if (!/^9\d{8}$/.test(nacional)) return null;
  const partes = ['Olá equipa, sou gerente de um negócio na plataforma e quero pedir uma alteração.'];
  if (negocioNome) partes.push(`Negócio: ${negocioNome}.`);
  if (assunto) partes.push(`Alteração: ${assunto}.`);
  return `https://wa.me/244${nacional}?text=${encodeURIComponent(partes.join(' '))}`;
}

// ---------- Isolamento por dono ----------
export function negociosDoDono(negocios, ownerId) {
  if (!ownerId) return [];
  return (negocios ?? []).filter((n) => n.owner_id === ownerId);
}

export function negocioDoDono(negocios, ownerId, negocioId) {
  return negociosDoDono(negocios, ownerId).find((n) => n.id === negocioId) ?? null;
}

export function produtosDoNegocio(produtos, negocioId) {
  return (produtos ?? []).filter((p) => p.business_id === negocioId);
}

// Um produto só é do dono se o negócio dele for do dono.
export function produtoDoDono(produtos, negocios, ownerId, produtoId) {
  const produto = (produtos ?? []).find((p) => p.id === produtoId);
  if (!produto) return null;
  return negocioDoDono(negocios, ownerId, produto.business_id) ? produto : null;
}

// ---------- Estado visível para o dono (só leitura) ----------
const ESTADOS_DONO = {
  pendente: { rotulo: 'Em análise', explicacao: 'O registo está a ser analisado pela equipa. Ainda não aparece nas buscas.' },
  ativo: { rotulo: 'Visível nas buscas', explicacao: 'O negócio está aprovado e aparece nas buscas dos clientes.' },
  recusado: { rotulo: 'Não aprovado', explicacao: 'O registo não foi aprovado. Corrige os dados e fala com a equipa para nova análise.' },
  suspenso: { rotulo: 'Suspenso', explicacao: 'O negócio está suspenso e não aparece nas buscas. Fala com a equipa.' },
};
export function estadoParaDono(status) {
  return ESTADOS_DONO[status] ?? { rotulo: status ?? '—', explicacao: '' };
}

export function disponibilidadeProduto(produto) {
  if (!produto?.ativo) return { chave: 'oculto', rotulo: 'Oculto (não aparece nas buscas)' };
  if (produto.stock != null && Number(produto.stock) <= 0) {
    return { chave: 'esgotado', rotulo: 'Esgotado' };
  }
  return { chave: 'disponivel', rotulo: 'Disponível' };
}

// ---------- Horário: jsonb → texto editável ----------
const NOMES_DIAS = { seg: 'Seg', ter: 'Ter', qua: 'Qua', qui: 'Qui', sex: 'Sex', sab: 'Sáb', dom: 'Dom' };
const ORDEM_DIAS = Object.keys(NOMES_DIAS);
const horaCurta = (h) => String(h).replace(/:00$/, 'h').replace(':', 'h');

export function horarioParaTexto(horario) {
  if (!horario || typeof horario !== 'object') return '';
  const dias = ORDEM_DIAS.filter((d) => horario[d]?.abre && horario[d]?.fecha);
  if (!dias.length) return '';
  const { abre, fecha } = horario[dias[0]];
  const iguais = dias.every((d) => horario[d].abre === abre && horario[d].fecha === fecha);
  if (!iguais) return ''; // horário irregular: dono reescreve em texto simples
  if (abre === '00:00' && fecha === '24:00' && dias.length === 7) return '24h';
  const intervalo = `${horaCurta(abre)}–${horaCurta(fecha)}`;
  if (dias.length === 7) return `todos os dias ${intervalo}`;
  const indices = dias.map((d) => ORDEM_DIAS.indexOf(d));
  const seguidos = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
  const rotuloDias = seguidos && dias.length > 1
    ? `${NOMES_DIAS[dias[0]]}–${NOMES_DIAS[dias[dias.length - 1]]}`
    : dias.map((d) => NOMES_DIAS[d]).join(', ');
  // validarHorario só aceita intervalo ou dia único; lista com vírgulas
  // volta vazia para o dono reescrever (não inventar horário).
  if (!seguidos && dias.length > 1) return '';
  return `${rotuloDias} ${intervalo}`;
}


// ---------- Localização no mapa (coordenadas) ----------
// A web pública já usa latitude/longitude (distância "perto de mim",
// botão de localização exacto, JSON-LD geo) e as colunas existem desde
// 0001, mas o dono não tinha como as indicar — negócio real nunca
// tinha distância calculada. O dono cola o link do Google Maps do
// negócio (ou as coordenadas) e extraímos só os números; o link em si
// não é guardado. Vazio = por indicar, não se inventa posição.
const NUM_COORD = '(-?\\d{1,3}(?:\\.\\d+)?)';
export function coordenadasDeTexto(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return { ok: true, latitude: null, longitude: null };
  const padroes = [
    new RegExp(`!3d${NUM_COORD}!4d${NUM_COORD}`), // link de lugar do Maps
    new RegExp(`@${NUM_COORD},${NUM_COORD}`), // link com vista do mapa
    new RegExp(`[?&](?:q|query|ll|center)=${NUM_COORD},${NUM_COORD}`),
    new RegExp(`^${NUM_COORD}\\s*[,; ]\\s*${NUM_COORD}$`), // coordenadas coladas
  ];
  for (const re of padroes) {
    const m = t.match(re);
    if (!m) continue;
    const latitude = Number(m[1]);
    const longitude = Number(m[2]);
    // Angola: latitude aprox. -18 a -4, longitude aprox. 11 a 18,5.
    // Fora disto é engano (ex.: coordenadas trocadas ou de outro país).
    if (latitude >= -18 && latitude <= -4 && longitude >= 11 && longitude <= 18.5) {
      return { ok: true, latitude, longitude };
    }
    return { ok: false, erro: 'Essa localização não parece ser em Angola. Confirma o link do mapa do negócio.' };
  }
  return { ok: false, erro: 'Não consegui ler a localização. Cola o link do Google Maps do negócio ou as coordenadas (ex.: -8.8383, 13.2344).' };
}

export function coordenadasParaTexto(negocio) {
  if (typeof negocio?.latitude === 'number' && typeof negocio?.longitude === 'number') {
    return `${negocio.latitude}, ${negocio.longitude}`;
  }
  return '';
}

// ---------- Edição do negócio (dados básicos) ----------
// Entrada do formulário: nome, descricao, bairro, municipio, endereco,
// whatsapp, localizacaoMapa (link/coordenadas, opcional),
// horario (texto), categoriaId, telefone, condicoesEntrega,
// condicoesGarantia, promocao. Qualquer campo de moderação na entrada
// é ignorado. Município vazio na edição = ainda por indicar (negócios
// antigos, de antes da coluna existir — migração 0006); preenchido tem
// de ser um município de Luanda reconhecido.
export function validarEdicaoNegocio(entrada = {}) {
  const erros = {};
  const dados = {};

  const nome = String(entrada.nome ?? '').trim().replace(/\s+/g, ' ');
  if (nome.length < 3) erros.nome = 'Nome do negócio é obrigatório (mínimo 3 letras).';
  else if (nome.length > 80) erros.nome = 'Nome demasiado longo (máximo 80 caracteres).';
  else dados.name = nome;

  const descricao = String(entrada.descricao ?? '').trim();
  if (descricao.length > 500) erros.descricao = 'Descrição demasiado longa (máximo 500 caracteres).';
  else dados.description = descricao || null;

  const bairro = validarBairro(entrada.bairro);
  if (!bairro.ok) erros.bairro = bairro.erro; else dados.bairro = bairro.normalizado;

  if (entrada.municipio != null && String(entrada.municipio).trim() !== '') {
    const municipio = validarMunicipio(entrada.municipio);
    if (!municipio.ok) erros.municipio = municipio.erro;
    else dados.municipio = municipio.normalizado;
  } else if ('municipio' in entrada) {
    dados.municipio = null;
  }

  // Endereço (rua/número/ponto de referência): opcional, texto livre
  // curto. A página pública já o mostrava ("Endereço:") e o JSON-LD já
  // o usava, mas não havia coluna (migração 0007) nem campo no dono —
  // negócio real nunca mostrava a rua. Vazio = por indicar, não inventa.
  const endereco = String(entrada.endereco ?? '').trim().replace(/\s+/g, ' ');
  if (endereco.length > 160) erros.endereco = 'Endereço demasiado longo (máximo 160 caracteres).';
  else dados.endereco = endereco || null;

  if ('localizacaoMapa' in entrada) {
    const coords = coordenadasDeTexto(entrada.localizacaoMapa);
    if (!coords.ok) erros.localizacaoMapa = coords.erro;
    else { dados.latitude = coords.latitude; dados.longitude = coords.longitude; }
  }

  const whatsapp = normalizarWhatsapp(entrada.whatsapp);
  if (!whatsapp.ok) erros.whatsapp = whatsapp.erro; else dados.whatsapp = whatsapp.normalizado;

  const horario = validarHorario(entrada.horario);
  if (!horario.ok) erros.horario = horario.erro; else dados.horario = horario.normalizado;

  if (entrada.categoriaId) dados.category_id = entrada.categoriaId;

  const telefone = String(entrada.telefone ?? '').trim();
  dados.telefone = telefone || null;
  dados.condicoes_entrega = String(entrada.condicoesEntrega ?? '').trim() || null;
  dados.condicoes_garantia = String(entrada.condicoesGarantia ?? '').trim() || null;
  dados.promocao = String(entrada.promocao ?? '').trim() || null;

  // Termos/livro de reclamações: colunas desde 0001 e links públicos
  // previstos na captura, mas o dono não tinha campo e a página
  // pública não os mostrava. Opcional; só http(s), sem inventar.
  for (const [campo, coluna, rotulo] of [
    ['termosUrl', 'termos_url', 'termos'],
    ['livroReclamacoesUrl', 'livro_reclamacoes_url', 'livro de reclamações'],
  ]) {
    const bruto = String(entrada[campo] ?? '').trim();
    if (!bruto) { dados[coluna] = null; continue; }
    let url = null;
    try { url = new URL(bruto); } catch { /* erro abaixo */ }
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || bruto.length > 500) {
      erros[campo] = `Link de ${rotulo} inválido. Cola o endereço completo, a começar por https://`;
    } else dados[coluna] = url.href;
  }

  return { ok: Object.keys(erros).length === 0, erros, dados };
}

// Lista branca final do PATCH ao negócio: mesmo que `dados` traga
// campos de moderação, não passam.
const CAMPOS_EDITAVEIS_NEGOCIO = [
  'name', 'description', 'bairro', 'municipio', 'endereco', 'latitude', 'longitude', 'whatsapp', 'horario',
  'category_id',
  'telefone', 'condicoes_entrega', 'condicoes_garantia', 'promocao',
  'termos_url', 'livro_reclamacoes_url',
];
export function payloadEdicaoNegocio(dados = {}) {
  const payload = {};
  for (const campo of CAMPOS_EDITAVEIS_NEGOCIO) {
    if (campo in dados) payload[campo] = dados[campo];
  }
  return payload;
}

// ---------- Novo negócio do dono (entra pendente; admin aprova) ----------
// Reutiliza validarRegisto; o payload NÃO leva status/ativo (o trigger
// força pendente/false) nem NIF (vai para business_private, à parte).
export function validarNovoNegocio(entrada = {}, categorias = []) {
  const { ok, erros, dados } = validarRegisto(entrada);
  const categoria = categorias.find((c) => c.slug === dados.categoria);
  if (ok && categorias.length && !categoria) {
    erros.categoria = 'Categoria ainda não existe no catálogo. Escolhe outra.';
  }
  return {
    ok: Object.keys(erros).length === 0,
    erros,
    dados,
    categoriaId: categoria?.id ?? null,
  };
}

export function payloadNovoNegocio(dados, ownerId, categoriaId) {
  if (!ownerId) throw new Error('É preciso entrar na conta para registar o negócio.');
  return {
    owner_id: ownerId,
    slug: dados.slug || gerarSlug(dados.nome),
    name: dados.nome,
    description: dados.descricao ?? null,
    category_id: categoriaId ?? null,
    bairro: dados.bairro,
    // Município é obrigatório e validado no registo, mas antes caía
    // fora do payload (e nem coluna tinha — migração 0006): a busca
    // por zona/município nunca encontrava negócios reais.
    municipio: dados.municipio ?? null,
    cidade: 'Luanda',
    horario: dados.horario ?? {},
    whatsapp: dados.whatsapp,
    // status/ativo/is_exemplo de propósito fora: servidor decide.
  };
}

// ---------- Produto/serviço do dono ----------
// Como validarProduto (registo), mas preço e categoria obrigatórios e
// descrição/disponibilidade incluídas, como pede a área do dono.
export function validarProdutoDono(entrada = {}) {
  const base = validarProduto(entrada);
  const erros = { ...base.erros };
  if (base.dados.precoKz == null && !erros.preco) {
    erros.preco = 'Preço é obrigatório (ex.: 750 ou 1.500,50).';
  }
  const categoriaId = entrada.categoriaId ?? entrada.category_id ?? '';
  if (!categoriaId) erros.categoria = 'Escolhe a categoria.';
  const descricao = String(entrada.descricao ?? '').trim();
  if (descricao.length > 500) erros.descricao = 'Descrição demasiado longa (máximo 500 caracteres).';
  // Condições do produto (ex.: troca em 7 dias): coluna desde 0001,
  // mas o dono não tinha campo e a web só as usava se não houvesse
  // descrição. Opcional, separadas da descrição.
  const condicoes = String(entrada.condicoes ?? '').trim();
  if (condicoes.length > 300) erros.condicoes = 'Condições demasiado longas (máximo 300 caracteres).';
  const nome = base.dados.nome;
  if (nome.length > 120) erros.nome = 'Nome demasiado longo (máximo 120 caracteres).';
  return {
    ok: Object.keys(erros).length === 0,
    erros,
    dados: {
      ...base.dados,
      descricao: descricao || null,
      condicoes: condicoes || null,
      categoriaId: categoriaId || null,
      ativo: entrada.ativo !== false && entrada.disponivel !== false,
    },
  };
}

const CAMPOS_PRODUTO = [
  'business_id', 'category_id', 'tipo', 'name', 'description',
  'price_kz', 'stock', 'unidade', 'condicoes', 'ativo',
];
export function payloadProduto(dados, negocioId) {
  if (!negocioId) throw new Error('Escolhe o negócio do produto.');
  const bruto = {
    business_id: negocioId,
    category_id: dados.categoriaId ?? dados.category_id ?? null,
    tipo: dados.tipo ?? 'produto',
    name: dados.nome ?? dados.name,
    description: dados.descricao ?? dados.description ?? null,
    price_kz: dados.precoKz ?? dados.price_kz ?? null,
    stock: dados.stock ?? null,
    unidade: dados.unidade ?? null,
    condicoes: dados.condicoes ?? null,
    ativo: dados.ativo !== false,
  };
  const payload = {};
  for (const campo of CAMPOS_PRODUTO) payload[campo] = bruto[campo];
  return payload;
}

// ---------- Estado demo (fictício, só browser) ----------
// Dois donos fictícios: a área mostra só os do dono demo, para provar
// o isolamento mesmo sem Supabase.
export const DONO_DEMO_ID = 'dono-demo';
export function estadoDemoInicial() {
  return {
    categorias: [
      { id: 'cat-alimentar', slug: 'alimentar', name: 'Alimentar' },
      { id: 'cat-beleza', slug: 'beleza', name: 'Beleza' },
      { id: 'cat-telemoveis', slug: 'telemoveis-electronica', name: 'Telemóveis e electrónica' },
      { id: 'cat-roupa', slug: 'roupa', name: 'Roupa' },
      { id: 'cat-servicos', slug: 'servicos', name: 'Serviços' },
      { id: 'cat-outra', slug: 'outra', name: 'Outra' },
    ],
    negocios: [
      {
        id: 'neg-demo-1', owner_id: DONO_DEMO_ID, slug: 'mercearia-exemplo',
        name: 'Mercearia Exemplo (fictício)', description: 'Loja de bairro fictícia para demonstração.',
        category_id: 'cat-alimentar', bairro: 'Sapú 2', cidade: 'Luanda',
        whatsapp: '+244923000001', telefone: null, municipio: 'Kilamba Kiaxi',
        endereco: 'Rua de Exemplo, Sapú 2 (fictício)', latitude: -8.92, longitude: 13.3,
        horario: { seg: { abre: '08:00', fecha: '20:00' }, ter: { abre: '08:00', fecha: '20:00' }, qua: { abre: '08:00', fecha: '20:00' }, qui: { abre: '08:00', fecha: '20:00' }, sex: { abre: '08:00', fecha: '20:00' }, sab: { abre: '08:00', fecha: '20:00' } },
        condicoes_entrega: 'Entrega no bairro', condicoes_garantia: null, promocao: null,
        status: 'ativo', ativo: true, is_exemplo: true, created_at: '2026-12-20T10:00:00Z',
      },
      {
        id: 'neg-demo-2', owner_id: DONO_DEMO_ID, slug: 'barbearia-exemplo',
        name: 'Barbearia Exemplo (fictício)', description: null,
        category_id: 'cat-beleza', bairro: 'Kilamba Kiaxi', cidade: 'Luanda',
        whatsapp: '+244923000002', telefone: null, municipio: 'Kilamba Kiaxi', horario: {},
        condicoes_entrega: null, condicoes_garantia: null, promocao: null,
        status: 'pendente', ativo: false, is_exemplo: true, created_at: '2026-12-21T08:00:00Z',
      },
      {
        // Negócio de OUTRO dono fictício: nunca deve aparecer na área demo.
        id: 'neg-outro', owner_id: 'outro-dono-demo', slug: 'loja-de-outro-exemplo',
        name: 'Loja de Outro Dono (fictício)', description: null,
        category_id: 'cat-telemoveis', bairro: 'Viana', cidade: 'Luanda',
        whatsapp: '+244923000003', telefone: null, municipio: 'Viana', horario: {},
        condicoes_entrega: null, condicoes_garantia: null, promocao: null,
        status: 'ativo', ativo: true, is_exemplo: true, created_at: '2026-12-20T11:00:00Z',
      },
    ],
    produtos: [
      { id: 'prod-demo-1', business_id: 'neg-demo-1', category_id: 'cat-alimentar', tipo: 'produto', name: 'Arroz branco 1 kg (fictício)', description: 'Saco de 1 kg.', price_kz: 750, stock: 40, unidade: 'kg', ativo: true, is_exemplo: true },
      { id: 'prod-demo-2', business_id: 'neg-demo-1', category_id: 'cat-alimentar', tipo: 'produto', name: 'Óleo alimentar 1 L (fictício)', description: null, price_kz: 1800, stock: 0, unidade: 'litro', ativo: true, is_exemplo: true },
      { id: 'prod-demo-3', business_id: 'neg-demo-2', category_id: 'cat-beleza', tipo: 'servico', name: 'Corte de cabelo (fictício)', description: null, price_kz: 2000, stock: null, unidade: null, ativo: true, is_exemplo: true },
      { id: 'prod-outro', business_id: 'neg-outro', category_id: 'cat-telemoveis', tipo: 'produto', name: 'Telemóvel de outro dono (fictício)', description: null, price_kz: 85000, stock: 2, unidade: null, ativo: true, is_exemplo: true },
    ],
    privados: [], // NIF/alvará fictícios: nunca públicos
  };
}

// Operações demo de escrita: bloqueadas como no modo real (gerente só
// visualiza). Mantidas como funções para qualquer chamada antiga falhar
// com mensagem clara em vez de escrever.
export function demoGuardarNegocio() {
  bloquearEscritaGerente();
}

export function demoCriarNegocio() {
  bloquearEscritaGerente();
}

export function demoGuardarProduto() {
  bloquearEscritaGerente();
}

export function demoApagarProduto() {
  bloquearEscritaGerente();
}
