/** @type {import('next').NextConfig} */
export default {
  // Pacotes partilhados fora da app (monorepo simples, file: dependencies).
  transpilePackages: ['@produto/registo', '@produto/dono'],
};
