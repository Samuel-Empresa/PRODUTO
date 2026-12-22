/** @type {import('next').NextConfig} */
export default {
  // Pacote partilhado fora da app (monorepo simples, file: dependency).
  transpilePackages: ['@produto/registo', '@produto/procura'],
};
