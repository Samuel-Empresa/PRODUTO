import type { CollectionConfig } from 'payload'

import { campoSoAdmin, leituraCatalogo, soAdmin } from '../lib/acesso'
import { negocioNovoDoDono, preencherSlug, syncApagarNegocio, syncNegocio } from '../lib/hooks'

export const MUNICIPIOS_LUANDA = [
  'Belas', 'Cabiri', 'Cacuaco', 'Calumbo', 'Cazenga', 'Funda', 'Hoji ya Henda',
  'Ícolo e Bengo', 'Ingombota', 'Kilamba', 'Kilamba Kiaxi', 'Luanda', 'Maianga',
  'Mulenvos', 'Mussulo', 'Quiçama', 'Rangel', 'Sambizanga', 'Talatona', 'Viana',
]

/**
 * Negócios — espelho editável do catálogo. O dono troca texto/foto/WhatsApp
 * aqui; publicado + aprovado sincroniza para o Supabase (site público).
 * Rascunho (draft) = ainda não está no site; publicar = botão "Publicar".
 */
export const Businesses: CollectionConfig = {
  slug: 'businesses',
  labels: { singular: 'Negócio', plural: 'Negócios' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'bairro', 'municipio', 'estadoModeracao', '_status', 'dono'],
    group: 'Catálogo',
    description: 'Lojas e serviços da plataforma. Edita, guarda como rascunho e publica quando estiver pronto.',
  },
  versions: { drafts: true },
  access: {
    read: leituraCatalogo({ estadoModeracao: { equals: 'aprovado' } }),
    // Gestão só interna (admin/equipa). Gerente só lê os seus.
    create: soAdmin,
    update: soAdmin,
    delete: soAdmin,
  },
  hooks: {
    beforeChange: [preencherSlug, negocioNovoDoDono],
    afterChange: [syncNegocio],
    afterDelete: [syncApagarNegocio],
  },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome do negócio', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Endereço curto (slug)',
      unique: true,
      index: true,
      admin: { description: 'Preenche-se sozinho a partir do nome. Ex.: "mercearia-do-sapu".' },
    },
    {
      name: 'descricao',
      type: 'textarea',
      label: 'Descrição',
      admin: { description: 'O que vende/faz, em palavras simples. É isto que o cliente lê.' },
    },
    {
      name: 'fotoCapa',
      type: 'upload',
      relationTo: 'media',
      label: 'Foto de capa',
      admin: { description: 'Foto principal do negócio (frente da loja, prateleiras…).' },
    },
    {
      name: 'videoUrl',
      type: 'text',
      label: 'Vídeo do negócio (YouTube/Vimeo)',
      admin: { description: 'Link do vídeo da loja. Só YouTube ou Vimeo aparecem na plataforma.' },
    },
    {
      name: 'galeria',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      label: 'Mais fotos',
    },
    {
      name: 'categoria',
      type: 'relationship',
      relationTo: 'categories',
      label: 'Categoria',
    },
    {
      name: 'whatsapp',
      type: 'text',
      label: 'WhatsApp',
      admin: { description: 'Número com indicativo. Ex.: +244 9xx xxx xxx. É o botão de contacto do cliente.' },
    },
    { name: 'telefone', type: 'text', label: 'Telefone (alternativo)' },
    { name: 'bairro', type: 'text', label: 'Bairro', admin: { description: 'Ex.: Sapú 2.' } },
    {
      name: 'municipio',
      type: 'select',
      label: 'Município',
      options: MUNICIPIOS_LUANDA.map((m) => ({ label: m, value: m })),
    },
    {
      name: 'endereco',
      type: 'text',
      label: 'Endereço / referência',
      admin: { description: 'Ex.: "Rua 12, junto ao mercado".' },
    },
    {
      name: 'horarioTexto',
      type: 'text',
      label: 'Horário',
      admin: { description: 'Ex.: "Seg–Sáb 8h–20h, Dom 9h–14h".' },
    },
    { name: 'condicoesEntrega', type: 'textarea', label: 'Condições de entrega' },
    { name: 'condicoesGarantia', type: 'textarea', label: 'Condições de garantia' },
    { name: 'promocao', type: 'text', label: 'Promoção atual', admin: { description: 'Ex.: "10% de desconto esta semana". Vazio = sem promoção.' } },
    { name: 'latitude', type: 'number', label: 'Latitude (mapa)', admin: { description: 'Opcional, para "perto de mim". Ex.: -8.8383.' } },
    { name: 'longitude', type: 'number', label: 'Longitude (mapa)', admin: { description: 'Ex.: 13.2344.' } },
    { name: 'termosUrl', type: 'text', label: 'Link dos termos e condições' },
    { name: 'livroReclamacoesUrl', type: 'text', label: 'Link do livro de reclamações' },
    {
      name: 'dono',
      type: 'relationship',
      relationTo: 'users',
      label: 'Dono',
      required: true,
      access: { update: campoSoAdmin },
      admin: { description: 'Quem gere este negócio no painel. Só o admin muda.' },
    },
    {
      name: 'estadoModeracao',
      type: 'select',
      label: 'Estado (moderação)',
      required: true,
      defaultValue: 'em-analise',
      options: [
        { label: 'Em análise', value: 'em-analise' },
        { label: 'Aprovado (pode ir ao site)', value: 'aprovado' },
        { label: 'Suspenso', value: 'suspenso' },
      ],
      access: { create: campoSoAdmin, update: campoSoAdmin },
      admin: { description: 'Só o admin aprova/suspende. Negócio novo nasce "Em análise".' },
    },
    {
      name: 'destaque',
      type: 'checkbox',
      label: 'Destaque na página inicial',
      defaultValue: false,
      access: { create: campoSoAdmin, update: campoSoAdmin },
    },
    {
      name: 'supabaseId',
      type: 'text',
      label: 'ID no Supabase (automático)',
      access: { read: campoSoAdmin, create: campoSoAdmin, update: campoSoAdmin },
      admin: {
        description: 'Preenchido pela sincronização. Não mexer à mão.',
        readOnly: true,
      },
    },
  ],
}
