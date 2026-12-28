import type { CollectionConfig } from 'payload'

import { soAdmin } from '../lib/acesso'
import { enviarProvedorParaSupabase } from '../lib/sync-provedores'

/**
 * Provedores de IA — nós somos o provedor da app web.
 *
 * Registo gerido só pela equipa interna: prioridade, modelo, ativo,
 * timeout, atraso de corrida e quota diária conhecida. Ao gravar, a linha
 * é empurrada para `public.ai_providers` no Supabase, onde o Worker a lê
 * (cache de 60 s). Chaves NUNCA entram aqui — só o nome da variável onde
 * a chave vive no Worker. Gerente não vê nem edita; público também não.
 * Ver docs/gestor-provedores.md.
 */
export const AiProviders: CollectionConfig = {
  slug: 'ai-providers',
  labels: { singular: 'Provedor de IA', plural: 'Provedores de IA' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'funcao', 'modelo', 'prioridade', 'ativo', 'quotaDiaria'],
    group: 'Administração',
    description:
      'Fornecedores de IA atrás do nosso Worker. Ordem por prioridade; o seguinte só entra se o anterior demorar (corrida com atraso) ou falhar. Chaves ficam só no Worker — aqui vai apenas o nome da variável.',
  },
  access: {
    read: soAdmin,
    create: soAdmin,
    update: soAdmin,
    delete: soAdmin,
  },
  hooks: {
    afterChange: [
      async ({ doc }) => {
        const resultado = await enviarProvedorParaSupabase(doc as Record<string, unknown>)
        if (!resultado.ok) {
          console.log(`[sync provedor] ${doc.slug}/${doc.funcao} não sincronizou: ${resultado.erro}`)
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ doc }) => {
        // Apagar no painel desativa no Worker (não apaga o histórico de uso).
        await enviarProvedorParaSupabase({ ...(doc as Record<string, unknown>), ativo: false })
        return doc
      },
    ],
  },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome do provedor', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Código do provedor (slug)',
      required: true,
      index: true,
      admin: {
        description:
          'Tem de ser um slug conhecido do Worker: groq, kafox, openrouter, cerebras, mistral, cloudflare, upstash. Slug desconhecido é ignorado pelo Worker.',
      },
    },
    {
      name: 'funcao',
      type: 'select',
      label: 'Função',
      required: true,
      defaultValue: 'texto',
      options: [
        { label: 'Texto (Modo IA / assistente)', value: 'texto' },
        { label: 'Visão (pesquisa por foto)', value: 'visao' },
        { label: 'Embeddings (busca por significado)', value: 'embeddings' },
      ],
    },
    {
      name: 'modelo',
      type: 'text',
      label: 'Modelo',
      admin: {
        description: 'Vazio = modelo definido no Worker (env/defeito do código). Preencher aqui passa a mandar.',
      },
    },
    {
      name: 'prioridade',
      type: 'number',
      label: 'Prioridade (menor entra primeiro)',
      required: true,
      defaultValue: 100,
      min: 0,
    },
    { name: 'ativo', type: 'checkbox', label: 'Ativo na rota', defaultValue: true },
    {
      name: 'timeoutMs',
      type: 'number',
      label: 'Tempo limite por tentativa (ms)',
      defaultValue: 12000,
      min: 1000,
      max: 60000,
    },
    {
      name: 'atrasoCorridaMs',
      type: 'number',
      label: 'Atraso de corrida (ms)',
      defaultValue: 3000,
      min: 0,
      max: 30000,
      admin: {
        description:
          'Quanto esperar por este provedor antes de deixar o seguinte entrar. 3000 = equilíbrio entre velocidade e não desperdiçar créditos gratuitos.',
      },
    },
    {
      name: 'quotaDiaria',
      type: 'number',
      label: 'Quota gratuita conhecida (pedidos/dia)',
      min: 1,
      admin: {
        description:
          'Só preencher com limite confirmado (ex.: OpenRouter :free = 50). Vazio = desconhecida; nunca inventar.',
      },
    },
    {
      name: 'variavelChave',
      type: 'text',
      label: 'Nome da variável da chave no Worker',
      admin: {
        description: 'Ex.: GROQ_API_KEY. Nunca colar aqui o valor da chave.',
      },
    },
    { name: 'notas', type: 'textarea', label: 'Notas' },
  ],
}
