/** @type {import('next').NextConfig} */
export default {
  // Export estático: a app é toda client-side (Supabase REST/Auth no
  // browser), por isso gera HTML em out/ para alojar no Cloudflare
  // Pages (plano gratuito, sem servidor Node).
  output: 'export',
  // /login/ -> out/login/index.html (o Pages serve diretórios).
  trailingSlash: true,
  // Sem servidor de imagens no export estático.
  images: { unoptimized: true },
  // Pacote partilhado fora da app (monorepo simples, file: dependency).
  transpilePackages: ['@produto/registo', '@produto/procura', '@produto/planos', '@produto/emails'],
};
