import type { CollectionConfig } from 'payload'

import { campoSoAdmin, ehAdmin, soAdmin } from '../lib/acesso'

/**
 * Utilizadores do painel. Admin gere tudo; dono gere os seus negócios,
 * produtos e fotos. Contas novas são criadas pelo admin aqui no painel
 * (sem código) — o registo público de donos continua no Supabase Auth.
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
  access: {
    // Admin vê todos; cada dono só se vê a si próprio.
    read: ({ req: { user } }) => {
      if (!user) return false
      if (ehAdmin(user as never)) return true
      return { id: { equals: user.id } }
    },
    create: soAdmin,
    update: ({ req: { user } }) => {
      if (!user) return false
      if (ehAdmin(user as never)) return true
      return { id: { equals: user.id } }
    },
    delete: soAdmin,
    admin: ({ req: { user } }) => Boolean(user),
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
        { label: 'Dono de negócio (só os seus)', value: 'dono' },
      ],
      // Só o admin muda o tipo de conta — um dono nunca se promove a admin.
      access: { create: campoSoAdmin, update: campoSoAdmin },
      admin: { description: 'Administrador vê tudo. Dono só vê os seus negócios, produtos e fotos.' },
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
