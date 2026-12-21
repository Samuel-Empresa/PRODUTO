import { defineConfig } from 'astro/config';

// PRODUTO (nome temporário) — site estático, leve para telemóveis em Luanda.
// Sem adaptador: o build gera HTML estático (dist/), publicável em qualquer
// alojamento estático / Cloudflare Pages. A busca corre no browser.
export default defineConfig({
  base: process.env.PUBLIC_BASE_PATH || '/',
  output: 'static',
  trailingSlash: 'ignore',
});
