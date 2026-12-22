// @produto/procura — procura sem resposta → prioridades de captura.
//
// Transforma o histórico de buscas (search_history: query, resultados,
// created_at — sem bairro nem categoria na tabela) em inteligência de
// captura de negócios: o que as pessoas procuram e não encontram (ou
// encontram pouco), agrupado por termo normalizado + bairro, com
// contagem, última procura e sugestão de que tipo de negócio captar
// primeiro (liga docs/captura-negocios.md §6 a dados reais).
//
// Privacidade (regras duras, não opcionais por omissão):
//  - Nunca devolve consultas individuais nem texto original: só termos
//    normalizados (sinónimos PT-AO de @produto/busca) agregados.
//  - Grupos com menos de MINIMO_PRIVACIDADE buscas ficam ocultos
//    (limiar k-anonimato simples); o resumo só diz quantos grupos/
//    buscas foram ocultados, nunca o quê.
//  - Antes de normalizar, apaga emails, URLs e sequências de dígitos
//    tipo telefone/NIF que alguém tenha escrito na consulta.
//  - Isto é para o admin (RLS: só admin lê search_history); mesmo
//    assim a saída é agregada para poder ser mostrada/partilhada em
//    resumos de captura sem expor ninguém.
//
// Import relativo (não '@produto/busca') para os testes da raiz
// correrem em Node sem npm install prévio em cada package — mesmo
// padrão de packages/dono → packages/registo.
import {
  extrairIntencao, canonicalizarTermo, normalizarTexto,
} from '../../busca/src/index.js';

/** Mínimo de buscas por grupo para o grupo poder aparecer (privacidade). */
export const MINIMO_PRIVACIDADE = 3;

/** Buscas com mais resultados do que isto não são "procura sem resposta". */
export const MAX_RESULTADOS_FRACO = 2;

// Termos genéricos que não dizem o que captar (a categoria vem dos outros).
const TERMOS_GENERICOS = new Set([
  'loja', 'urgente', 'disponivel', 'comprar', 'compra', 'vender', 'vende',
  'procuro', 'quero', 'preciso', 'perto', 'barato', 'barata',
]);

// Categoria inferida do termo canónico → tipo de negócio a captar e
// prioridade de captura (docs/captura-negocios.md §6: 1 = captar já,
// 2 = a seguir, 3 = depois; null = não captar nesta fase).
export const CATEGORIAS_CAPTURA = {
  alimentar: {
    nome: 'Alimentar / mercearia', prioridade: 1,
    tipoNegocio: 'mercearia, cantina ou mini-mercado',
    termos: ['arroz', 'feijao', 'oleo', 'acucar', 'massa', 'farinha',
      'leite', 'sal', 'frango', 'carne', 'peixe', 'peixaria', 'talho',
      'bebida', 'agua', 'gas', 'sabao', 'fralda'],
  },
  beleza: {
    nome: 'Beleza / barbearia', prioridade: 1,
    tipoNegocio: 'barbearia ou salão de beleza',
    termos: ['barbearia', 'corte', 'barba', 'beleza'],
  },
  'telemoveis-electronica': {
    nome: 'Telemóveis e electrónica', prioridade: 1,
    tipoNegocio: 'loja de telemóveis/electrónica com reparação',
    termos: ['telemovel', 'ecra', 'reparacao', 'bateria', 'carregador',
      'capa', 'pelicula', 'auscultadores', 'computador', 'televisao',
      'geleira', 'fogao', 'ventoinha', 'gerador', 'painel', 'solar'],
  },
  padaria: {
    nome: 'Padaria / pastelaria', prioridade: 2,
    tipoNegocio: 'padaria ou pastelaria',
    termos: ['padaria', 'pao', 'bolo'],
  },
  'roupa-calcado': {
    nome: 'Roupa e calçado', prioridade: 2,
    tipoNegocio: 'loja de roupa/calçado',
    termos: ['roupa', 'sapatilhas'],
  },
  comida: {
    nome: 'Comida pronta', prioridade: 2,
    tipoNegocio: 'restaurante ou take-away',
    termos: ['restaurante'],
  },
  servicos: {
    nome: 'Serviços', prioridade: 3,
    tipoNegocio: 'prestador de serviços (electricista, canalizador, técnico…)',
    termos: ['canalizacao', 'electricista', 'mecanico', 'costura',
      'limpeza', 'explicacao', 'fotografia', 'transporte', 'taxi',
      'mota', 'carro', 'combustivel', 'arrendamento'],
  },
  'papelaria-impressao': {
    nome: 'Papelaria / impressão / cyber', prioridade: 3,
    tipoNegocio: 'papelaria, fotocópias ou cyber',
    termos: ['impressao', 'recarga', 'internet'],
  },
  'farmacia-saude': {
    nome: 'Farmácia / saúde', prioridade: null,
    tipoNegocio: 'farmácia (não captar nesta fase: regras próprias)',
    termos: ['farmacia'],
  },
};

const TERMO_PARA_CATEGORIA = new Map();
for (const [slug, cat] of Object.entries(CATEGORIAS_CAPTURA)) {
  for (const termo of cat.termos) TERMO_PARA_CATEGORIA.set(termo, slug);
}

/** Categoria de captura de uma lista de termos canónicos ('outro' se nenhuma). */
export function categoriaDoTermo(termosCanonicos) {
  for (const termo of termosCanonicos ?? []) {
    const slug = TERMO_PARA_CATEGORIA.get(termo);
    if (slug) return slug;
  }
  return 'outro';
}

/**
 * Apaga dados pessoais que possam vir escritos na consulta (email, URL,
 * telefone/NIF/cartão como sequência longa de dígitos) ANTES de qualquer
 * normalização. O que sobra é só vocabulário de procura.
 */
export function limparDadosPessoais(texto) {
  return String(texto ?? '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    // +244 9xx xxx xxx, 923000001, NIF e afins: 7+ dígitos (com espaços/-).
    .replace(/\+?\d[\d\s-]{6,}\d/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza uma consulta para agregação: termos canónicos PT-AO
 * (celular/fone → telemovel), sem genéricos, bairro extraído da frase
 * (search_history não tem coluna de bairro) e categoria de captura.
 * Devolve null se não sobrar termo aproveitável.
 */
export function normalizarConsultaProcura(consulta, bairroIndicado) {
  const limpa = limparDadosPessoais(consulta);
  if (!limpa) return null;
  const intencao = extrairIntencao(limpa);
  const termos = [];
  for (const bruto of intencao.termos) {
    const canonico = canonicalizarTermo(bruto);
    if (TERMOS_GENERICOS.has(canonico) || TERMOS_GENERICOS.has(bruto)) continue;
    // Token só de dígitos longos nunca é termo de procura (defesa extra).
    if (/^\d{5,}$/.test(canonico)) continue;
    if (!termos.includes(canonico)) termos.push(canonico);
    if (termos.length >= 5) break;
  }
  if (termos.length === 0) return null;
  const bairro = String(bairroIndicado ?? '').trim() || intencao.bairro || null;
  return {
    termo: termos.join(' '),
    termos,
    bairro,
    categoria: categoriaDoTermo(termos),
  };
}

/** Sugestão de captura em português simples para um grupo agregado. */
export function sugestaoCaptura({ categoria, termo, bairro }) {
  const onde = bairro ? ` em ${bairro}` : ' (bairro não indicado nas buscas)';
  if (categoria === 'farmacia-saude') {
    return `Procura por "${termo}"${onde}, mas farmácias ficam fora da `
      + 'captura nesta fase (regras próprias, docs/captura-negocios.md §6). '
      + 'Registar a procura; não abordar já.';
  }
  const cat = CATEGORIAS_CAPTURA[categoria];
  if (!cat) {
    return `Captar negócio que venda/ofereça "${termo}"${onde} `
      + '(categoria ainda não mapeada — confirmar o tipo no terreno).';
  }
  return `Captar ${cat.tipoNegocio}${onde} com "${termo}" e preço claro `
    + `(prioridade ${cat.prioridade} da captura).`;
}

function dataValida(valor) {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function resultadosValidos(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

function novoGrupo(base) {
  return {
    ...base, buscas: 0, semResultado: 0, poucosResultados: 0,
    ultimaProcura: null, primeiraProcura: null,
  };
}

function somarBusca(grupo, resultados, quando) {
  grupo.buscas += 1;
  if (resultados === 0) grupo.semResultado += 1;
  else grupo.poucosResultados += 1;
  if (quando) {
    const iso = quando.toISOString();
    if (!grupo.ultimaProcura || iso > grupo.ultimaProcura) grupo.ultimaProcura = iso;
    if (!grupo.primeiraProcura || iso < grupo.primeiraProcura) grupo.primeiraProcura = iso;
  }
}

/**
 * Pontuação explicável de um grupo: procura sem resultado pesa o dobro
 * da procura com poucos resultados; recência e prioridade de captura da
 * categoria (docs/captura-negocios.md §6) desempatam. Devolve também os
 * motivos em português, para o admin perceber o ranking sem caixa negra.
 */
export function pontuarGrupo(grupo, agora) {
  const motivos = [];
  let pontos = grupo.semResultado * 2 + grupo.poucosResultados;
  if (grupo.semResultado > 0) {
    motivos.push(`${grupo.semResultado} busca(s) sem nenhum resultado (×2)`);
  }
  if (grupo.poucosResultados > 0) {
    motivos.push(`${grupo.poucosResultados} busca(s) com poucos resultados (×1)`);
  }
  const ultima = dataValida(grupo.ultimaProcura);
  const ref = dataValida(agora) ?? new Date();
  if (ultima) {
    const dias = (ref.getTime() - ultima.getTime()) / 86_400_000;
    if (dias <= 7) { pontos += 2; motivos.push('procurado nos últimos 7 dias (+2)'); }
    else if (dias <= 30) { pontos += 1; motivos.push('procurado nos últimos 30 dias (+1)'); }
  }
  const cat = CATEGORIAS_CAPTURA[grupo.categoria];
  if (cat?.prioridade === 1) { pontos += 2; motivos.push('categoria prioritária na captura (+2)'); }
  else if (cat?.prioridade === 2) { pontos += 1; motivos.push('categoria de 2.ª prioridade na captura (+1)'); }
  else if (grupo.categoria === 'farmacia-saude') {
    motivos.push('farmácia/saúde: fora da captura nesta fase (sem bónus)');
  }
  return { pontos, motivos };
}

function ordenarGrupos(grupos) {
  return grupos.sort((a, b) =>
    b.pontos - a.pontos
    || b.buscas - a.buscas
    || String(b.ultimaProcura ?? '').localeCompare(String(a.ultimaProcura ?? ''))
    || a.termo.localeCompare(b.termo));
}

/**
 * Agrega buscas de search_history em prioridades de captura.
 *
 * @param {Array} buscas linhas {query, resultados, created_at, bairro?}
 *   (aceita também consulta/termo, results, criado_em/data).
 * @param {object} [opcoes]
 * @param {number} [opcoes.minimoContagem=3] limiar de privacidade por grupo.
 * @param {number} [opcoes.maxResultados=2] acima disto a busca é excluída
 *   (já há resposta suficiente; não é procura por satisfazer).
 * @param {number} [opcoes.limite=20] máximo de prioridades devolvidas.
 * @param {Date|string} [opcoes.agora] referência de recência (testes).
 * @returns {{prioridades: Array, porCategoria: Array, porBairro: Array,
 *   resumo: object}} só agregados acima do limiar; nunca consultas soltas.
 */
export function prioridadesCaptura(buscas, opcoes = {}) {
  const minimo = Math.max(1, Math.floor(opcoes.minimoContagem ?? MINIMO_PRIVACIDADE));
  const maxResultados = Math.max(0, Math.floor(opcoes.maxResultados ?? MAX_RESULTADOS_FRACO));
  const limite = Math.max(1, Math.floor(opcoes.limite ?? 20));
  const agora = dataValida(opcoes.agora) ?? new Date();

  const linhas = Array.isArray(buscas) ? buscas : [];
  const resumo = {
    totalRecebidas: linhas.length,
    consideradas: 0,
    excluidasComResultados: 0,
    invalidas: 0,
    semBairroIndicado: 0,
    gruposOcultosPrivacidade: 0,
    buscasOcultasPrivacidade: 0,
    minimoContagem: minimo,
    maxResultados,
  };

  const porTermoBairro = new Map();
  const porCategoriaMap = new Map();
  const porBairroMap = new Map();

  for (const linha of linhas) {
    if (!linha || typeof linha !== 'object') { resumo.invalidas += 1; continue; }
    const resultados = resultadosValidos(
      linha.resultados ?? linha.results ?? linha.n_resultados);
    const normalizada = normalizarConsultaProcura(
      linha.query ?? linha.consulta ?? linha.termo, linha.bairro);
    if (resultados === null || !normalizada) { resumo.invalidas += 1; continue; }
    if (resultados > maxResultados) { resumo.excluidasComResultados += 1; continue; }

    resumo.consideradas += 1;
    if (!normalizada.bairro) resumo.semBairroIndicado += 1;
    const quando = dataValida(linha.created_at ?? linha.criado_em ?? linha.data);

    const chave = `${normalizada.termo}\u0000${normalizarTexto(normalizada.bairro ?? '')}`;
    if (!porTermoBairro.has(chave)) {
      porTermoBairro.set(chave, novoGrupo({
        termo: normalizada.termo, termos: normalizada.termos,
        bairro: normalizada.bairro, categoria: normalizada.categoria,
      }));
    }
    somarBusca(porTermoBairro.get(chave), resultados, quando);

    if (!porCategoriaMap.has(normalizada.categoria)) {
      porCategoriaMap.set(normalizada.categoria, novoGrupo({
        termo: normalizada.categoria, categoria: normalizada.categoria,
        nome: CATEGORIAS_CAPTURA[normalizada.categoria]?.nome ?? 'Outro / por mapear',
      }));
    }
    somarBusca(porCategoriaMap.get(normalizada.categoria), resultados, quando);

    if (normalizada.bairro) {
      const chaveBairro = normalizarTexto(normalizada.bairro);
      if (!porBairroMap.has(chaveBairro)) {
        porBairroMap.set(chaveBairro, novoGrupo({
          termo: normalizada.bairro, bairro: normalizada.bairro, categoria: null,
        }));
      }
      somarBusca(porBairroMap.get(chaveBairro), resultados, quando);
    }
  }

  // Privacidade: grupo abaixo do limiar não aparece em lado nenhum.
  const visiveis = [];
  for (const grupo of porTermoBairro.values()) {
    if (grupo.buscas < minimo) {
      resumo.gruposOcultosPrivacidade += 1;
      resumo.buscasOcultasPrivacidade += grupo.buscas;
    } else visiveis.push(grupo);
  }

  const prioridades = ordenarGrupos(visiveis.map((grupo) => {
    const { pontos, motivos } = pontuarGrupo(grupo, agora);
    return {
      ...grupo, pontos, motivos,
      sugestao: sugestaoCaptura(grupo),
    };
  })).slice(0, limite);

  const agregar = (mapa) => ordenarGrupos(
    [...mapa.values()]
      .filter((g) => g.buscas >= minimo)
      .map((g) => ({ ...g, ...pontuarGrupo(g, agora) })),
  );

  return {
    prioridades,
    porCategoria: agregar(porCategoriaMap),
    porBairro: agregar(porBairroMap),
    resumo,
  };
}
