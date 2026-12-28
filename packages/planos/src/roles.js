// Papéis (roles) da plataforma — bases Open SaaS adaptadas.
//
// Open SaaS tem dois papéis (admin/user via `isAdmin`). Aqui há três,
// porque a moderação de negócios vai precisar de ajuda sem entregar
// dinheiro nem definições:
//  - admin: tudo (planos/preços, pagamentos, utilizadores, definições).
//  - moderador: vê a fila de moderação, negócios e estatísticas;
//    NÃO confirma pagamentos, NÃO mexe em planos nem em utilizadores.
//    (Escrita de moderação fica para quando houver privilégios por
//    coluna/RPC — ver docs/open-saas-adaptacao.md.)
//  - dono: gere só os seus negócios/produtos e vê as suas subscrições
//    e pagamentos. Não é uma linha na base: é implícito por
//    `businesses.owner_id = auth.uid()` (RLS existente).
// Quem procura no catálogo não tem conta nem papel.
//
// A fonte de verdade na base é `public.user_roles` + `public.admins`
// (compatível: is_admin() lê das duas, migração 0008). Esta lista é
// para a interface mostrar/esconder ecrãs; a segurança a sério é RLS.

export const PAPEIS = Object.freeze(['admin', 'moderador', 'dono']);

export const PERMISSOES = Object.freeze({
  admin: Object.freeze([
    'moderar_negocios', 'gerir_negocios', 'ver_estatisticas',
    'gerir_planos', 'confirmar_pagamentos', 'gerir_subscricoes',
    'gerir_utilizadores', 'gerir_emails', 'gerir_definicoes',
    'editar_proprio_negocio', 'ver_propria_subscricao',
  ]),
  moderador: Object.freeze([
    'ver_moderacao', 'ver_negocios', 'ver_estatisticas',
  ]),
  dono: Object.freeze([
    'editar_proprio_negocio', 'ver_propria_subscricao',
  ]),
});

export function pode(papel, permissao) {
  return (PERMISSOES[papel] ?? []).includes(permissao);
}

export const ROTULOS_PAPEL = Object.freeze({
  admin: 'Administrador',
  moderador: 'Moderador',
  dono: 'Dono de negócio',
});
