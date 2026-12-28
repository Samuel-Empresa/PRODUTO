import type { CollectionConfig } from 'payload'

import { leituraAtivos, soAdmin } from '../lib/acesso'
import { preencherSlug } from '../lib/hooks'

/** Categorias do catálogo (alimentar, telemóveis…). Admin gere, dono escolhe. */
export const Categories: CollectionConfig = {
  slug: 'categories',
  labels: { singular: 'Categoria', plural: 'Categorias' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'slug', 'ordem', 'ativo'],
    group: 'Catálogo',
    description: 'Tipos de negócio/produto que o cliente usa para procurar.',
  },
  access: {
    read: leituraAtivos,
    create: soAdmin,
    update: soAdmin,
    delete: soAdmin,
  },
  hooks: { beforeChange: [preencherSlug] },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome da categoria', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Endereço curto (slug)',
      unique: true,
      index: true,
      admin: { description: 'Preenche-se sozinho a partir do nome. Ex.: "alimentar".' },
    },
    { name: 'descricao', type: 'textarea', label: 'Descrição' },
    {
      name: 'ordem',
      type: 'number',
      label: 'Ordem no site',
      defaultValue: 0,
      admin: { description: 'Número menor aparece primeiro.' },
    },
    {
      name: 'ativo',
      type: 'checkbox',
      label: 'Visível no site',
      defaultValue: true,
      admin: { description: 'Desliga para esconder a categoria sem apagar.' },
    },
  ],
}
