import type { CollectionConfig } from 'payload'

import { campoSoAdmin, ehAdmin, soAdmin } from '../lib/acesso'

/**
 * Utilizadores. Painel interno só para admin/equipa (Samuel, 2026-12-28);
 * gerente/dono não entra aqui nem gere negócios/produtos/fotos — apenas
 * visualiza na área do gerente (apps/dono). Contas criadas pelo admin.
 */
export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Utilizador', plural: 'Utilizadores' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'email', 'role', 'plano'],
    group: 'Administração',
    description: 'Quem entra no painel: administradores e donos de negócio.',
  },
  auth: true,
  hooks: {
    beforeChange: [
      // O PRIMEIRO utilizador de sempre (criado no ecrã inicial do /admin
      // numa instalação nova, ex.: Render) tem de nascer administrador —
      // senão nascia "dono" (default) e ninguém conseguia gerir a
      // plataforma. A partir do segundo, vale o que o admin escolher.
      async ({ data, operation, req }) => {
        if (operation !== 'create') return data
        const { totalDocs } = await req.payload.count({
          collection: 'users',
          overrideAccess: true,
        })
        if (totalDocs === 0) return { ...data, role: 'admin' }
        return data
      },
    ],
  },
  access: {
    // Admin vê todos; cada dono só se vê a si próprio.
    read: ({ req: { user } }) => {
      if (!user) return false
      if (ehAdmin(user as never)) return true
      return { id: { equals: user.id } }
    },
    create: soAdmin,
    // Gestão de contas só interna. Gerente lê-se a si próprio (read acima),
    // mas não edita nem entra no painel interno.
    update: soAdmin,
    delete: soAdmin,
    admin: ({ req: { user } }) => ehAdmin(user as never),
  },
  fields: [
    {
      name: 'nome',
      type: 'text',
      label: 'Nome',
      required: true,
      admin: { description: 'Nome da pessoa (aparece no painel).' },
    },
    {
      name: 'role',
      type: 'select',
      label: 'Tipo de conta',
      required: true,
      defaultValue: 'dono',
      options: [
        { label: 'Administrador (gere tudo)', value: 'admin' },
        { label: 'Gerente de negócio (só visualiza)', value: 'dono' },
      ],
      // Só o admin muda o tipo de conta — um dono nunca se promove a admin.
      access: { create: campoSoAdmin, update: campoSoAdmin },
      admin: { description: 'Administrador/equipa gere tudo no painel interno. Gerente (dono) só visualiza na área do gerente, não gere aqui.' },
    },
    {
      name: 'telefone',
      type: 'text',
      label: 'Telefone / WhatsApp',
      admin: { description: 'Contacto da pessoa (não aparece no site público).' },
    },
    {
      name: 'plano',
      type: 'relationship',
      relationTo: 'plans',
      label: 'Plano',
      access: { create: campoSoAdmin, update: campoSoAdmin },
      admin: { description: 'Plano do dono (grátis, destaque…). Só o admin muda.' },
    },
  ],
}
