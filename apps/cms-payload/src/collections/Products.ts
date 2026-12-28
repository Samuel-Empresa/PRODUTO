import type { CollectionConfig } from 'payload'

import { campoSoAdmin, comLogin, escritaDoDono, leituraCatalogo } from '../lib/acesso'
import { produtoDoDono, syncApagarProduto, syncProduto } from '../lib/hooks'

/**
 * Produtos e serviços. O dono troca preço/foto/stock aqui, sem código;
 * publicado sincroniza para o Supabase (busca pública).
 */
export const Products: CollectionConfig = {
  slug: 'products',
  labels: { singular: 'Produto / Serviço', plural: 'Produtos e Serviços' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'precoKz', 'stock', 'disponibilidade', '_status', 'negocio'],
    group: 'Catálogo',
    description: 'O que cada negócio vende. Preço em kwanzas, foto e stock editáveis a qualquer momento.',
  },
  versions: { drafts: true },
  access: {
    read: leituraCatalogo({ disponibilidade: { not_equals: 'oculto' } }),
    create: comLogin,
    update: escritaDoDono,
    delete: escritaDoDono,
  },
  hooks: {
    beforeChange: [produtoDoDono],
    afterChange: [syncProduto],
    afterDelete: [syncApagarProduto],
  },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome do produto/serviço', required: true },
    {
      name: 'tipo',
      type: 'select',
      label: 'Tipo',
      required: true,
      defaultValue: 'produto',
      options: [
        { label: 'Produto', value: 'produto' },
        { label: 'Serviço', value: 'servico' },
      ],
    },
    { name: 'descricao', type: 'textarea', label: 'Descrição' },
    {
      name: 'precoKz',
      type: 'number',
      label: 'Preço (KZ)',
      min: 0,
      admin: { description: 'Preço em kwanzas. Ex.: 750.' },
    },
    {
      name: 'foto',
      type: 'upload',
      relationTo: 'media',
      label: 'Foto',
      admin: { description: 'Foto do produto. Envia do telemóvel ou computador.' },
    },
    { name: 'galeria', type: 'upload', relationTo: 'media', hasMany: true, label: 'Mais fotos' },
    {
      name: 'stock',
      type: 'number',
      label: 'Stock (quantidade)',
      min: 0,
      admin: { description: 'Quantos há. 0 mostra como esgotado na busca.' },
    },
    {
      name: 'unidade',
      type: 'select',
      label: 'Unidade',
      options: ['unidade', 'kg', 'litro', 'pacote', 'caixa', 'saco', 'serviço'].map((u) => ({
        label: u,
        value: u,
      })),
    },
    {
      name: 'disponibilidade',
      type: 'select',
      label: 'Disponibilidade',
      required: true,
      defaultValue: 'mostrar',
      options: [
        { label: 'Mostrar no site', value: 'mostrar' },
        { label: 'Esgotado (mostrar, sem stock)', value: 'esgotado' },
        { label: 'Oculto (não mostrar)', value: 'oculto' },
      ],
    },
    { name: 'condicoes', type: 'textarea', label: 'Condições (entrega, garantia…)' },
    { name: 'categoria', type: 'relationship', relationTo: 'categories', label: 'Categoria' },
    {
      name: 'negocio',
      type: 'relationship',
      relationTo: 'businesses',
      label: 'Negócio',
      required: true,
      admin: { description: 'A que negócio pertence. Só os teus negócios são aceites.' },
    },
    {
      name: 'dono',
      type: 'relationship',
      relationTo: 'users',
      label: 'Dono',
      access: { update: campoSoAdmin },
      admin: { description: 'Preenchido automaticamente a partir do negócio.', readOnly: true },
    },
    {
      name: 'destaque',
      type: 'checkbox',
      label: 'Destaque',
      defaultValue: false,
      access: { create: campoSoAdmin, update: campoSoAdmin },
    },
    {
      name: 'supabaseId',
      type: 'text',
      label: 'ID no Supabase (automático)',
      access: { read: campoSoAdmin, create: campoSoAdmin, update: campoSoAdmin },
      admin: { description: 'Preenchido pela sincronização. Não mexer à mão.', readOnly: true },
    },
  ],
}
