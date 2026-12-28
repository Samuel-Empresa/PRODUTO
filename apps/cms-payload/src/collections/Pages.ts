import type { CollectionConfig } from 'payload'

import { ehAdmin, soAdmin } from '../lib/acesso'
import { slugDoNome } from '../lib/hooks'

/**
 * Páginas de conteúdo (termos, ajuda, sobre…). Admin edita texto sem código;
 * publicado fica legível pela API para a web pública mostrar.
 */
export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Página', plural: 'Páginas de conteúdo' },
  admin: {
    useAsTitle: 'titulo',
    defaultColumns: ['titulo', 'slug', '_status', 'updatedAt'],
    group: 'Conteúdo',
    description: 'Textos do site: termos, privacidade, ajuda, sobre a plataforma.',
  },
  versions: { drafts: true },
  access: {
    // Rascunhos só admin/equipa; gerente/público só publicado.
    read: ({ req: { user } }) =>
      ehAdmin(user as never) ? true : ({ _status: { equals: 'published' } } as never),
    create: soAdmin,
    update: soAdmin,
    delete: soAdmin,
  },
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (data && !data.slug && typeof data.titulo === 'string') data.slug = slugDoNome(data.titulo)
        return data
      },
    ],
  },
  fields: [
    { name: 'titulo', type: 'text', label: 'Título', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Endereço curto (slug)',
      unique: true,
      index: true,
      admin: { description: 'Preenche-se sozinho. Ex.: "termos", "ajuda".' },
    },
    { name: 'conteudo', type: 'richText', label: 'Texto da página' },
  ],
}
