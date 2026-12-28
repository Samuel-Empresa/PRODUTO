/**
 * Capa visual do cartão do feed (inspiração: cartões grandes com imagem
 * do Google Discover — técnica adaptada, sem marca nem conteúdo Google).
 *
 * Enquanto a foto real do negócio/produto não vem do Payload, a capa é
 * 100% CSS/SVG inline: gradiente determinístico por categoria + ícone
 * simples da categoria + iniciais. Zero pedidos de rede, zero peso em
 * dados móveis — importante em telemóveis baratos em Luanda.
 *
 * Quando o Payload entregar `fotoUrl` (negócio ou produto), o render
 * usa a foto real (validada por `fotoSegura`) e a capa CSS fica só
 * como reserva. Nada aqui inventa foto de negócio real.
 */

export type IconeCapa =
  | 'alimentar' | 'beleza' | 'telemovel' | 'moda' | 'farmacia' | 'loja';

export interface TemaCapa {
  icone: IconeCapa;
  /** dois tons do gradiente da capa (CSS) */
  cores: [string, string];
  /** rótulo curto da categoria para a capa (ex.: "Alimentar") */
  rotulo: string;
}

// Paletas por categoria: tons quentes e distintos, texto branco por
// cima só em elementos grandes/decorativos (aria-hidden).
const TEMAS: Record<IconeCapa, { cores: [string, string][]; rotulo: string }> = {
  alimentar: {
    cores: [['#b45309', '#f59e0b'], ['#9a3412', '#ea580c'], ['#854d0e', '#eab308']],
    rotulo: 'Alimentar',
  },
  beleza: {
    cores: [['#0f766e', '#2dd4bf'], ['#155e75', '#22d3ee'], ['#365314', '#84cc16']],
    rotulo: 'Beleza e cuidados',
  },
  telemovel: {
    cores: [['#1d4ed8', '#38bdf8'], ['#3730a3', '#818cf8'], ['#0e7490', '#22d3ee']],
    rotulo: 'Telemóveis e electrónica',
  },
  moda: {
    cores: [['#be123c', '#fb7185'], ['#9333ea', '#e879f9'], ['#9d174d', '#f472b6']],
    rotulo: 'Moda',
  },
  farmacia: {
    cores: [['#047857', '#34d399'], ['#0f766e', '#5eead4']],
    rotulo: 'Farmácia e saúde',
  },
  loja: {
    cores: [['#0b6e4f', '#34d399'], ['#334155', '#94a3b8'], ['#7c2d12', '#fb923c']],
    rotulo: 'Negócio local',
  },
};

function semAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Ícone/tema a partir do texto da categoria (PT-AO, sem acentos). */
export function iconeDaCategoria(categoria?: string): IconeCapa {
  const c = semAcentos(categoria ?? '');
  if (/aliment|mercearia|cantina|padaria|mercado|restaurante|comida/.test(c)) return 'alimentar';
  if (/beleza|barbearia|cabelo|salao|cuidados/.test(c)) return 'beleza';
  if (/telemovel|electronic|telefone|informatica|tecnologia/.test(c)) return 'telemovel';
  if (/moda|roupa|calcado|vestuario/.test(c)) return 'moda';
  if (/farmacia|saude|clinica/.test(c)) return 'farmacia';
  return 'loja';
}

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * Tema determinístico: mesma categoria+nome → mesma capa sempre
 * (o cartão não muda de cor entre visitas nem entre build e cliente).
 */
export function temaCapa(categoria: string | undefined, nome: string): TemaCapa {
  const icone = iconeDaCategoria(categoria);
  const tema = TEMAS[icone];
  const cores = tema.cores[hash(`${categoria ?? ''}|${nome}`) % tema.cores.length]!;
  return { icone, cores, rotulo: (categoria ?? '').trim() || tema.rotulo };
}

/**
 * URL de foto vinda do Payload/CMS: só http(s) sem credenciais ou
 * caminho local absoluto ("/fotos/…", nunca "//host"). O resto não
 * vira <img> — cai para a capa CSS. Sem foto → null.
 */
export function fotoSegura(bruta?: string | null): string | null {
  const texto = (bruta ?? '').trim();
  if (!texto || texto.length > 1000) return null;
  if (texto.startsWith('/') && !texto.startsWith('//')) {
    return /^\/[^\s"'<>\\]+$/.test(texto) ? texto : null;
  }
  try {
    const url = new URL(texto);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
