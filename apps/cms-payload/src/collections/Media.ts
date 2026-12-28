import type { CollectionConfig } from 'payload'

import { comLogin, ehAdmin, escritaDoDono } from '../lib/acesso'
import { fotoDoDono } from '../lib/hooks'

/**
 * Fotos (negócios e produtos). Upload pelo painel, com tamanhos gerados
 * automaticamente. Em produção as fotos vão para storage S3-compatível
 * (Supabase Storage ou Cloudflare R2) — ver README.
 */
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Foto', plural: 'Fotos' },
  admin: {
    useAsTitle: 'alt',
    defaultColumns: ['alt', 'dono', 'updatedAt'],
    group: 'Catálogo',
    description: 'Fotos dos negócios e produtos. Envia aqui ou dentro de cada negócio/produto.',
  },
  access: {
    // Fotos são públicas (aparecem no catálogo); mexer só dono/admin.
    read: () => true,
    create: comLogin,
    update: escritaDoDono,
    delete: escritaDoDono,
  },
  hooks: { beforeChange: [fotoDoDono] },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Descrição da foto',
      required: true,
      admin: { description: 'Ex.: "Arroz 1 kg na prateleira". Ajuda quem não vê a imagem e a busca.' },
    },
    {
      name: 'dono',
      type: 'relationship',
      relationTo: 'users',
      label: 'Dono da foto',
      admin: {
        description: 'Preenchido automaticamente com quem enviou a foto.',
        condition: (_data, _sibling, { user }) => ehAdmin(user as never),
      },
    },
  ],
  upload: {
    mimeTypes: ['image/*'],
    imageSizes: [
      { name: 'miniatura', width: 400, height: 300, position: 'centre' },
      { name: 'cartao', width: 800, height: 600, position: 'centre' },
    ],
    adminThumbnail: 'miniatura',
  },
}
