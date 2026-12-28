/**
 * SEO/GEO — pronto para o lançamento, sem lançar já:
 * a pré-visualização continua com meta noindex (Base.astro) até Samuel
 * mandar tirar. Quando lançar: definir PUBLIC_SITE_URL com o domínio
 * real (canonical, Open Graph e sitemap passam a apontar para ele) e
 * remover o noindex.
 *
 * GEO aqui é geográfico (Luanda/bairros) e também "aparecer nas respostas"
 * (GEO generativo): dados estruturados JSON-LD LocalBusiness/Product com
 * preço em AOA, morada, coordenadas e WhatsApp, páginas estáticas por
 * bairro e por categoria com títulos em português — o que motores de
 * busca e assistentes lêem para recomendar um negócio local.
 */
import type { Negocio } from './tipos';
import { normalizarTelefone } from './contato';

export const NOME_PLATAFORMA = 'PRODUTO'; // nome temporário
export const DESCRICAO_PADRAO =
  'Procura produtos e serviços de negócios locais em Luanda, Angola, por texto ou por voz — com preço em kwanzas e contacto directo no WhatsApp. Grátis para quem procura e para os negócios.';

/** Domínio público; placeholder claramente de exemplo até ao lançamento. */
export function siteUrl(): string {
  const configurado = import.meta.env.PUBLIC_SITE_URL as string | undefined;
  return (configurado?.trim() || 'https://produto.exemplo').replace(/\/$/, '');
}

/** URL absoluta de um caminho interno (respeita PUBLIC_BASE_PATH). */
export function urlAbsoluta(caminho: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const limpo = caminho.replace(/^\//, '');
  return `${siteUrl()}${base}${limpo}`;
}

export function slugify(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface GrupoGeo {
  nome: string;
  slug: string;
  negocios: Negocio[];
}

function agrupar(negocios: Negocio[], chave: (n: Negocio) => string | undefined): GrupoGeo[] {
  const mapa = new Map<string, GrupoGeo>();
  for (const negocio of negocios) {
    const nome = chave(negocio)?.trim();
    if (!nome) continue;
    const slug = slugify(nome);
    const grupo = mapa.get(slug) ?? { nome, slug, negocios: [] };
    grupo.negocios.push(negocio);
    mapa.set(slug, grupo);
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

export function agruparPorBairro(negocios: Negocio[]): GrupoGeo[] {
  return agrupar(negocios, (n) => n.bairro);
}

export function agruparPorCategoria(negocios: Negocio[]): GrupoGeo[] {
  return agrupar(negocios, (n) => n.categoria);
}

/** Plural para títulos: "Alimentar" -> "Negócios alimentares", etc. */
const TITULO_CATEGORIA: Record<string, string> = {
  Alimentar: 'Lojas alimentares e cantinas',
  'Beleza e cuidados': 'Barbearias e beleza',
  'Telemóveis e electrónica': 'Telemóveis e electrónica',
  Moda: 'Roupa, calçado e moda',
};

export function tituloCategoria(categoria: string): string {
  return TITULO_CATEGORIA[categoria] ?? categoria;
}

// ---------------------------------------------------------------------------
// JSON-LD (schema.org)
// ---------------------------------------------------------------------------

/** Subtipo LocalBusiness pela categoria/nome — ajuda busca e assistentes. */
function tipoLocalBusiness(negocio: Negocio): string {
  const texto = `${negocio.categoria} ${negocio.nome}`.toLowerCase();
  if (/barbearia|beleza|cabeleireiro/.test(texto)) return 'HairSalon';
  if (/telemóvel|telemovel|electrónica|eletronica|celular/.test(texto)) return 'MobilePhoneStore';
  if (/padaria|pastelaria/.test(texto)) return 'Bakery';
  if (/farmácia|farmacia/.test(texto)) return 'Pharmacy';
  if (/restaurante|comida/.test(texto)) return 'Restaurant';
  if (/moda|roupa|calçado|calcado/.test(texto)) return 'ClothingStore';
  if (/alimentar|mercearia|cantina|mercado/.test(texto)) return 'GroceryStore';
  return 'LocalBusiness';
}

function telefoneInternacional(whatsapp?: string): string | undefined {
  const digitos = (whatsapp ?? '').replace(/\D/g, '');
  return digitos ? `+${digitos}` : undefined;
}

export function jsonLdNegocio(negocio: Negocio): Record<string, unknown> {
  const url = urlAbsoluta(`negocio/${negocio.slug}/`);
  const ofertas = negocio.produtos
    .filter((p) => p.precoKz != null)
    .map((produto) => ({
      '@type': 'Offer',
      price: produto.precoKz,
      priceCurrency: 'AOA',
      itemOffered: {
        '@type': produto.tipo === 'servico' ? 'Service' : 'Product',
        name: produto.nome,
        ...(produto.descricao ? { description: produto.descricao } : {}),
      },
      url,
    }));
  return {
    '@context': 'https://schema.org',
    '@type': tipoLocalBusiness(negocio),
    name: negocio.nome,
    // Dados fictícios dizem-no também nos dados estruturados.
    description: negocio.exemplo
      ? `${negocio.descricao ?? ''} (Negócio fictício de exemplo.)`.trim()
      : negocio.descricao,
    url,
    // Telefone de voz do dono quando existe e é válido; senão o
    // número do WhatsApp, como antes.
    ...(normalizarTelefone(negocio.telefone)?.e164 ?? telefoneInternacional(negocio.whatsapp)
      ? { telephone: normalizarTelefone(negocio.telefone)?.e164 ?? telefoneInternacional(negocio.whatsapp) }
      : {}),
    address: {
      '@type': 'PostalAddress',
      ...(negocio.endereco ? { streetAddress: negocio.endereco } : {}),
      addressLocality: negocio.bairro ?? negocio.cidade,
      addressRegion: 'Luanda',
      addressCountry: 'AO',
    },
    ...(negocio.latitude != null && negocio.longitude != null
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: negocio.latitude,
            longitude: negocio.longitude,
          },
        }
      : {}),
    areaServed: { '@type': 'City', name: 'Luanda' },
    ...(ofertas.length
      ? {
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: `Produtos e serviços de ${negocio.nome}`,
            itemListElement: ofertas,
          },
        }
      : {}),
  };
}

export function jsonLdListaNegocios(
  nome: string,
  negocios: Negocio[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: nome,
    numberOfItems: negocios.length,
    itemListElement: negocios.map((negocio, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: negocio.nome,
      url: urlAbsoluta(`negocio/${negocio.slug}/`),
    })),
  };
}

export function jsonLdBreadcrumb(
  itens: { nome: string; caminho: string }[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: itens.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.nome,
      item: urlAbsoluta(item.caminho),
    })),
  };
}

export function jsonLdPlataforma(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: NOME_PLATAFORMA,
    description: DESCRICAO_PADRAO,
    url: urlAbsoluta(''),
    inLanguage: 'pt-AO',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${urlAbsoluta('')}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** JSON-LD seguro para embutir em <script> (sem fechar a tag por acidente). */
export function jsonLdScript(dados: Record<string, unknown> | Record<string, unknown>[]): string {
  return JSON.stringify(dados).replace(/</g, '\\u003c');
}
