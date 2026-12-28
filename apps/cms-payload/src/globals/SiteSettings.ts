import type { GlobalConfig } from 'payload'

import { soAdmin } from '../lib/acesso'

/**
 * Definições da plataforma — um só ecrã, sem código: nome, textos da página
 * inicial, contactos de apoio e modo de manutenção.
 */
export const SiteSettings: GlobalConfig = {
  slug: 'definicoes',
  label: 'Definições da plataforma',
  admin: {
    group: 'Conteúdo',
    description: 'Nome da plataforma, textos da página inicial, contactos e manutenção.',
  },
  access: {
    read: () => true,
    update: soAdmin,
  },
  fields: [
    {
      name: 'nomePlataforma',
      type: 'text',
      label: 'Nome da plataforma',
      required: true,
      defaultValue: 'PRODUTO (nome temporário)',
    },
    { name: 'slogan', type: 'text', label: 'Frase curta (slogan)' },
    {
      name: 'textoInicialTitulo',
      type: 'text',
      label: 'Página inicial — título',
      defaultValue: 'O que procuras hoje?',
    },
    {
      name: 'textoInicialDescricao',
      type: 'textarea',
      label: 'Página inicial — texto de apoio',
      defaultValue: 'Pergunta por texto ou voz e encontra lojas perto de ti em Luanda.',
    },
    { name: 'whatsappSuporte', type: 'text', label: 'WhatsApp de apoio' },
    { name: 'emailSuporte', type: 'email', label: 'E-mail de apoio' },
    {
      name: 'manutencao',
      type: 'checkbox',
      label: 'Modo de manutenção',
      defaultValue: false,
      admin: { description: 'Liga para mostrar o aviso de manutenção no site.' },
    },
    {
      name: 'mensagemManutencao',
      type: 'textarea',
      label: 'Mensagem de manutenção',
      admin: { condition: (data) => Boolean(data?.manutencao) },
    },
  ],
}
