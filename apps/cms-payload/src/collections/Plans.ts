import type { CollectionConfig } from 'payload'

import { leituraAtivos, soAdmin } from '../lib/acesso'
import { preencherSlug } from '../lib/hooks'

/**
 * Planos para donos (grátis, destaque…). Só definição visual por agora:
 * cobrança real (Multicaixa Express/transferência) ainda não está ligada —
 * ver "Faltas" no README.
 */
export const Plans: CollectionConfig = {
  slug: 'plans',
  labels: { singular: 'Plano', plural: 'Planos' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'precoKzMes', 'limiteProdutos', 'ativo'],
    group: 'Administração',
    description: 'Planos oferecidos aos donos de negócio (preço, limites, vantagens).',
  },
  access: {
    read: leituraAtivos,
    create: soAdmin,
    update: soAdmin,
    delete: soAdmin,
  },
  hooks: { beforeChange: [preencherSlug] },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome do plano', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Endereço curto (slug)',
      unique: true,
      index: true,
      admin: { description: 'Preenche-se sozinho. Ex.: "gratis", "destaque".' },
    },
    { name: 'descricao', type: 'textarea', label: 'Descrição / vantagens' },
    {
      name: 'precoKzMes',
      type: 'number',
      label: 'Preço por mês (KZ)',
      min: 0,
      defaultValue: 0,
      admin: { description: '0 = grátis.' },
    },
    {
      name: 'limiteProdutos',
      type: 'number',
      label: 'Limite de produtos',
      min: 0,
      admin: { description: 'Vazio = sem limite definido.' },
    },
    {
      name: 'limiteFotos',
      type: 'number',
      label: 'Limite de fotos',
      min: 0,
      admin: { description: 'Vazio = sem limite definido.' },
    },
    {
      name: 'destaqueNaBusca',
      type: 'checkbox',
      label: 'Destaque na busca',
      defaultValue: false,
    },
    { name: 'ordem', type: 'number', label: 'Ordem no site', defaultValue: 0 },
    { name: 'ativo', type: 'checkbox', label: 'Visível / à venda', defaultValue: true },
  ],
}
