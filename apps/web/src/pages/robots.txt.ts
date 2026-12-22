import type { APIRoute } from 'astro';
import { urlAbsoluta } from '../lib/seo';

// robots.txt pronto para o lançamento. Nota: enquanto a pré-visualização
// tiver meta noindex (Base.astro), as páginas não são indexadas mesmo com
// Allow aqui — o noindex só sai por instrução de Samuel no lançamento.
export const GET: APIRoute = () => {
  const texto = [
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${urlAbsoluta('sitemap.xml')}`,
    '',
  ].join('\n');
  return new Response(texto, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
};
