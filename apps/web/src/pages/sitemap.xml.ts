import type { APIRoute } from 'astro';
import { carregarCatalogo } from '../lib/catalogo';
import { agruparPorBairro, agruparPorCategoria, urlAbsoluta } from '../lib/seo';

// Sitemap gerado no build a partir do catálogo: início, registar,
// bairros, categorias e cada negócio. URLs absolutas com PUBLIC_SITE_URL
// (placeholder de exemplo até ao lançamento; preview continua noindex).
export const GET: APIRoute = async () => {
  const { negocios } = await carregarCatalogo();
  const caminhos = [
    '',
    'registar/',
    'privacidade/',
    'termos/',
    'bairro/',
    ...agruparPorBairro(negocios).map((g) => `bairro/${g.slug}/`),
    'categoria/',
    ...agruparPorCategoria(negocios).map((g) => `categoria/${g.slug}/`),
    ...negocios.map((n) => `negocio/${n.slug}/`),
  ];
  const urls = caminhos
    .map((caminho) => `  <url><loc>${urlAbsoluta(caminho)}</loc></url>`)
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
