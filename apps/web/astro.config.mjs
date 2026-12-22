import { defineConfig } from 'astro/config';

// PRODUTO (nome temporário) — site estático, leve para telemóveis em Luanda.
// Sem adaptador: o build gera HTML estático (dist/), publicável em qualquer
// alojamento estático / Cloudflare Pages. A busca corre no browser.
export default defineConfig({
  // Domínio real no lançamento (canonical/sitemap/OG). Sem ele, seo.ts usa
  // um placeholder de exemplo e a pré-visualização fica noindex.
  site: process.env.PUBLIC_SITE_URL || undefined,
  base: process.env.PUBLIC_BASE_PATH || '/',
  output: 'static',
  trailingSlash: 'ignore',
});
