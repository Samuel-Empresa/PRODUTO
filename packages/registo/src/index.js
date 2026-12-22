// @produto/registo — validação do registo de negócios (Luanda, Angola).
// Regras vindas da documentação (funcional_plataforma.md US-010,
// seguranca_plataforma.md §validação) com duas correções registadas:
//  - WhatsApp: a doc trazia ^\+2449\d{7}$ (8 dígitos); o número angolano
//    tem 9 dígitos (9xx xxx xxx) — usa-se +244 9xx xxx xxx.
//  - NIF: a doc trazia ^\d{9}$ (pessoa singular); aceita-se também o NIF
//    de empresa com 10 dígitos começado por 5. NIF é opcional no registo
//    (negócios informais), mas se for dado tem de ser válido; nunca é
//    mostrado publicamente (business_private + máscara).

export const CATEGORIAS = [
  { slug: 'alimentar', nome: 'Alimentar' },
  { slug: 'beleza', nome: 'Beleza' },
  { slug: 'telemoveis-electronica', nome: 'Telemóveis e electrónica' },
  { slug: 'roupa', nome: 'Roupa' },
  { slug: 'servicos', nome: 'Serviços' },
  { slug: 'outra', nome: 'Outra' },
];

// Municípios de Luanda (divisão clássica + novos municípios de 2024).
export const MUNICIPIOS_LUANDA = [
  'Belas', 'Cabiri', 'Cacuaco', 'Calumbo', 'Cazenga', 'Funda',
  'Hoji ya Henda', 'Ícolo e Bengo', 'Ingombota', 'Kilamba',
  'Kilamba Kiaxi', 'Luanda', 'Maianga', 'Mulenvos', 'Mussulo',
  'Quiçama', 'Rangel', 'Sambizanga', 'Talatona', 'Viana',
];

export const ESTADOS = ['pendente', 'ativo', 'recusado', 'suspenso'];

// Transições permitidas do fluxo de moderação. Só admin aprova/recusa/
// suspende (imposto também por trigger+RLS na migração 0002).
const TRANSICOES = {
  pendente: { aprovar: 'ativo', recusar: 'recusado' },
  ativo: { suspender: 'suspenso' },
  suspenso: { reativar: 'ativo' },
  recusado: { reavaliar: 'pendente' },
};

export function transicaoEstado(atual, acao) {
  const destino = TRANSICOES[atual]?.[acao];
  if (!destino) {
    return { ok: false, erro: `Não é possível "${acao}" um registo "${atual}".` };
  }
  return { ok: true, estado: destino };
}

const semAcentos = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ---------- NIF ----------
export function validarNif(valor) {
  if (valor == null || String(valor).trim() === '') {
    return { ok: true, vazio: true, normalizado: null };
  }
  const digitos = String(valor).replace(/[\s.-]/g, '');
  if (/^\d{9}$/.test(digitos)) {
    return { ok: true, normalizado: digitos, tipo: 'singular' };
  }
  if (/^5\d{9}$/.test(digitos)) {
    return { ok: true, normalizado: digitos, tipo: 'empresa' };
  }
  return {
    ok: false,
    erro: 'NIF inválido: deve ter 9 dígitos (pessoa) ou 10 dígitos começado por 5 (empresa).',
  };
}

// Máscara para exibição (seguranca_plataforma.md): só últimos 2 dígitos.
export function mascaraNif(nif) {
  if (!nif) return null;
  const d = String(nif).replace(/\D/g, '');
  return d.length >= 2 ? `*****${d.slice(-2)}` : '*****';
}

// ---------- WhatsApp Angola ----------
export function normalizarWhatsapp(valor) {
  if (valor == null || String(valor).trim() === '') {
    return { ok: false, erro: 'WhatsApp é obrigatório.' };
  }
  let d = String(valor).replace(/[\s()-]/g, '');
  if (d.startsWith('+244')) d = d.slice(4);
  else if (d.startsWith('00244')) d = d.slice(5);
  else if (d.startsWith('244') && d.length === 12) d = d.slice(3);
  if (!/^9[1-9]\d{7}$/.test(d)) {
    return {
      ok: false,
      erro: 'WhatsApp inválido: usa um número angolano de 9 dígitos começado por 9 (ex.: 923 456 789).',
    };
  }
  return {
    ok: true,
    normalizado: `+244${d}`,
    exibicao: `+244 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`,
    link: `https://wa.me/244${d}`,
  };
}

// ---------- Preço KZ ----------
export function validarPrecoKz(valor) {
  if (valor == null || String(valor).trim() === '') {
    return { ok: false, erro: 'Preço é obrigatório.' };
  }
  if (typeof valor === 'number') {
    return precoNumero(valor);
  }
  let s = String(valor).trim().toLowerCase().replace(/kz|kwanzas?/g, '').trim();
  if (!/^[\d.,]+$/.test(s)) {
    return { ok: false, erro: 'Preço inválido: usa só números (ex.: 750 ou 1.500,50).' };
  }
  if (s.includes(',')) {
    // Formato PT: ponto = milhares, vírgula = decimais.
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.500 = mil e quinhentos
  }
  return precoNumero(Number(s));
}

function precoNumero(n) {
  if (!Number.isFinite(n) || n <= 0) {
    return { ok: false, erro: 'Preço deve ser maior que zero.' };
  }
  if (n > 100_000_000) {
    return { ok: false, erro: 'Preço demasiado alto (máximo 100.000.000 Kz).' };
  }
  const arredondado = Math.round(n * 100) / 100;
  if (Math.abs(arredondado - n) > 1e-9) {
    return { ok: false, erro: 'Preço pode ter no máximo 2 casas decimais.' };
  }
  return { ok: true, normalizado: arredondado };
}

export function formatarPrecoKz(n) {
  const [inteiro, decimal] = Number(n).toFixed(2).split('.');
  const agrupado = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimal === '00' ? `${agrupado} Kz` : `${agrupado},${decimal} Kz`;
}

// ---------- Horário ----------
// Aceita texto livre simples e devolve estrutura para businesses.horario:
//   "Seg–Sáb 08h–20h" | "seg a sex 8:00-17:30" | "todos os dias 07h-22h"
//   "24h" | "Seg-Dom 08h-20h, Dom fechado" (fechado só no fim, opcional)
const DIAS = {
  seg: 'seg', segunda: 'seg', ter: 'ter', terca: 'ter', qua: 'qua',
  quarta: 'qua', qui: 'qui', quinta: 'qui', sex: 'sex', sexta: 'sex',
  sab: 'sab', sabado: 'sab', dom: 'dom', domingo: 'dom',
};
const ORDEM_DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function horaParaMinutos(h, m) {
  const hh = Number(h), mm = Number(m ?? 0);
  if (hh > 24 || mm > 59 || (hh === 24 && mm !== 0)) return null;
  return hh * 60 + mm;
}
const minutosParaHora = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function validarHorario(valor) {
  if (valor == null || String(valor).trim() === '') {
    return { ok: true, vazio: true, normalizado: {} };
  }
  const texto = semAcentos(valor).replace(/[–—]/g, '-');
  if (/^24\s*h(oras)?$/.test(texto)) {
    const aberto = { abre: '00:00', fecha: '24:00' };
    return { ok: true, normalizado: Object.fromEntries(ORDEM_DIAS.map((d) => [d, aberto])) };
  }
  const m = texto.match(
    /^(?:(todos os dias)|([a-z]+)(?:\s*(?:-|a)\s*([a-z]+))?)\s+(\d{1,2})(?:[:h](\d{2})?)?h?\s*-\s*(\d{1,2})(?:[:h](\d{2})?)?h?(?:\s*,\s*([a-z]+)\s+fechado)?$/,
  );
  if (!m) {
    return {
      ok: false,
      erro: 'Horário inválido: usa por exemplo "Seg–Sáb 08h–20h" ou "todos os dias 07h–22h".',
    };
  }
  const [, todos, diaInicio, diaFim, hAbre, mAbre, hFecha, mFecha, diaFechado] = m;
  const abre = horaParaMinutos(hAbre, mAbre);
  let fecha = horaParaMinutos(hFecha, mFecha);
  if (abre === null || fecha === null) {
    return { ok: false, erro: 'Horário inválido: horas devem estar entre 00:00 e 24:00.' };
  }
  if (fecha === 0) fecha = 24 * 60; // "08h–00h" fecha à meia-noite
  if (fecha <= abre) {
    return { ok: false, erro: 'Horário inválido: a hora de fechar deve ser depois da de abrir.' };
  }
  let dias;
  if (todos) dias = [...ORDEM_DIAS];
  else {
    const ini = DIAS[diaInicio];
    const fim = diaFim ? DIAS[diaFim] : ini;
    if (!ini || !fim) {
      return { ok: false, erro: 'Horário inválido: dia da semana não reconhecido (seg, ter, qua, qui, sex, sáb, dom).' };
    }
    const i = ORDEM_DIAS.indexOf(ini), f = ORDEM_DIAS.indexOf(fim);
    if (f < i) return { ok: false, erro: 'Horário inválido: o intervalo de dias está ao contrário.' };
    dias = ORDEM_DIAS.slice(i, f + 1);
  }
  const normalizado = {};
  for (const d of dias) {
    normalizado[d] = { abre: minutosParaHora(abre), fecha: minutosParaHora(fecha) };
  }
  if (diaFechado) {
    const fechado = DIAS[diaFechado];
    if (!fechado) return { ok: false, erro: 'Horário inválido: dia fechado não reconhecido.' };
    delete normalizado[fechado];
  }
  return { ok: true, normalizado };
}

// ---------- Bairro / município ----------
export function validarMunicipio(valor) {
  if (valor == null || String(valor).trim() === '') {
    return { ok: false, erro: 'Município é obrigatório.' };
  }
  const encontrado = MUNICIPIOS_LUANDA.find((m) => semAcentos(m) === semAcentos(valor));
  if (!encontrado) {
    return {
      ok: false,
      erro: `Município não reconhecido em Luanda. Escolhe um de: ${MUNICIPIOS_LUANDA.join(', ')}.`,
    };
  }
  return { ok: true, normalizado: encontrado };
}

export function validarBairro(valor) {
  const s = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 2) return { ok: false, erro: 'Bairro é obrigatório (mínimo 2 letras).' };
  if (s.length > 60) return { ok: false, erro: 'Bairro demasiado longo (máximo 60 caracteres).' };
  if (!/^[\p{L}\d][\p{L}\d .'-]*$/u.test(s)) {
    return { ok: false, erro: 'Bairro só pode ter letras, números, espaços e . \' -' };
  }
  return { ok: true, normalizado: s };
}

// ---------- Slug ----------
export function gerarSlug(nome) {
  return semAcentos(nome)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// ---------- Registo completo ----------
// Campos obrigatórios (funcional US-010): nome, categoria, localização
// (bairro + município), WhatsApp. NIF e horário: opcionais mas validados.
// Produto principal e preço andam juntos: um sem o outro é erro.
export function validarRegisto(entrada = {}) {
  const erros = {};
  const dados = {};

  const nome = String(entrada.nome ?? '').trim().replace(/\s+/g, ' ');
  if (nome.length < 3) erros.nome = 'Nome do negócio é obrigatório (mínimo 3 letras).';
  else if (nome.length > 80) erros.nome = 'Nome demasiado longo (máximo 80 caracteres).';
  else { dados.nome = nome; dados.slug = gerarSlug(nome); }

  const categoria = CATEGORIAS.find(
    (c) => c.slug === entrada.categoria || semAcentos(c.nome) === semAcentos(entrada.categoria ?? ''),
  );
  if (!categoria) erros.categoria = 'Escolhe uma categoria válida.';
  else dados.categoria = categoria.slug;

  const bairro = validarBairro(entrada.bairro);
  if (!bairro.ok) erros.bairro = bairro.erro; else dados.bairro = bairro.normalizado;

  const municipio = validarMunicipio(entrada.municipio);
  if (!municipio.ok) erros.municipio = municipio.erro; else dados.municipio = municipio.normalizado;

  const whatsapp = normalizarWhatsapp(entrada.whatsapp);
  if (!whatsapp.ok) erros.whatsapp = whatsapp.erro;
  else { dados.whatsapp = whatsapp.normalizado; dados.whatsappExibicao = whatsapp.exibicao; }

  const nif = validarNif(entrada.nif);
  if (!nif.ok) erros.nif = nif.erro; else dados.nif = nif.normalizado;

  const horario = validarHorario(entrada.horario);
  if (!horario.ok) erros.horario = horario.erro; else dados.horario = horario.normalizado;

  const descricao = String(entrada.descricao ?? '').trim();
  if (descricao.length > 500) erros.descricao = 'Descrição demasiado longa (máximo 500 caracteres).';
  else if (descricao) dados.descricao = descricao;

  const produto = String(entrada.produto ?? '').trim();
  const temPreco = entrada.preco != null && String(entrada.preco).trim() !== '';
  if (produto && !temPreco) erros.preco = 'Indica o preço do produto/serviço principal.';
  if (!produto && temPreco) erros.produto = 'Indica o nome do produto/serviço principal.';
  if (produto && temPreco) {
    const preco = validarPrecoKz(entrada.preco);
    if (!preco.ok) erros.preco = preco.erro;
    else dados.produtoPrincipal = { nome: produto, precoKz: preco.normalizado };
  }

  dados.cidade = 'Luanda';
  dados.status = 'pendente'; // entra sempre pendente; admin aprova
  dados.ativo = false;

  return { ok: Object.keys(erros).length === 0, erros, dados };
}

// Validação de produto/serviço isolado (dashboard admin).
export function validarProduto(entrada = {}) {
  const erros = {};
  const nome = String(entrada.nome ?? '').trim();
  if (nome.length < 2) erros.nome = 'Nome do produto/serviço é obrigatório.';
  const tipo = entrada.tipo ?? 'produto';
  if (!['produto', 'servico'].includes(tipo)) erros.tipo = 'Tipo deve ser produto ou serviço.';
  let precoKz = null;
  if (entrada.preco != null && String(entrada.preco).trim() !== '') {
    const preco = validarPrecoKz(entrada.preco);
    if (!preco.ok) erros.preco = preco.erro; else precoKz = preco.normalizado;
  }
  let stock = null;
  if (entrada.stock != null && String(entrada.stock).trim() !== '') {
    stock = Number(entrada.stock);
    if (!Number.isInteger(stock) || stock < 0) erros.stock = 'Stock deve ser um número inteiro ≥ 0.';
  }
  return {
    ok: Object.keys(erros).length === 0,
    erros,
    dados: { nome, tipo, precoKz, stock, unidade: entrada.unidade?.trim() || null },
  };
}
