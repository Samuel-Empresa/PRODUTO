/** @type {import('next').NextConfig} */
export default {
  // Export estático: a app é toda client-side (Supabase REST/Auth no
  // browser), por isso gera HTML em out/ para alojar no Cloudflare
  // Pages (plano gratuito, sem servidor Node). A rota dinâmica
  // /negocios/[id] usa generateStaticParams placeholder + _redirects
  // (ver app/negocios/[id]/page.jsx e public/_redirects).
  output: 'export',
  // /login/ -> out/login/index.html (o Pages serve diretórios).
  trailingSlash: true,
  // Sem servidor de imagens no export estático.
  images: { unoptimized: true },
  // Pacotes partilhados fora da app (monorepo simples, file: dependencies).
  transpilePackages: ['@produto/registo', '@produto/dono'],
};
