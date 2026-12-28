/**
 * Seed de demonstração local (idempotente): admin + 2 gerentes demo (só leitura) + categorias +
 * planos + definições. Só para prova local — senhas de demonstração, nunca
 * usar em produção. Corre com: npm run seed
 */
import 'dotenv/config'
import { getPayload } from 'payload'

import config from './payload.config'

export const DEMO = {
  admin: { nome: 'Samuel (admin demo)', email: 'admin@demo.local', password: 'admin-demo-123', role: 'admin' },
  donoA: { nome: 'Dona A — Mercearia (demo)', email: 'dono-a@demo.local', password: 'dono-a-demo-123', role: 'dono' },
  donoB: { nome: 'Dono B — Barbearia (demo)', email: 'dono-b@demo.local', password: 'dono-b-demo-123', role: 'dono' },
} as const

const CATEGORIAS = [
  { nome: 'Alimentar', slug: 'alimentar', ordem: 1 },
  { nome: 'Telemóveis e Electrónica', slug: 'telemoveis', ordem: 2 },
  { nome: 'Beleza e Barbearia', slug: 'beleza', ordem: 3 },
  { nome: 'Roupa', slug: 'roupa', ordem: 4 },
  { nome: 'Serviços', slug: 'servicos', ordem: 5 },
]

const PLANOS = [
  { nome: 'Grátis', slug: 'gratis', precoKzMes: 0, limiteProdutos: 20, limiteFotos: 30, ordem: 1, descricao: 'Para começar: negócio visível na busca, produtos e fotos.' },
  { nome: 'Destaque', slug: 'destaque', precoKzMes: 5000, limiteProdutos: 200, limiteFotos: 300, destaqueNaBusca: true, ordem: 2, descricao: 'Destaque na busca e mais produtos/fotos.' },
]

async function garantir(payload: Awaited<ReturnType<typeof getPayload>>, collection: string, slugOuEmail: string, campo: string, data: Record<string, unknown>) {
  const existente = await payload.find({
    collection: collection as never,
    where: { [campo]: { equals: slugOuEmail } },
    limit: 1,
    overrideAccess: true,
  })
  if (existente.docs.length > 0) {
    console.log(`= ${collection} ${slugOuEmail} (já existe)`)
    return existente.docs[0]
  }
  const criado = await payload.create({ collection: collection as never, data: data as never, overrideAccess: true })
  console.log(`+ ${collection} ${slugOuEmail}`)
  return criado
}

const PROVEDORES_IA = [
  { nome: 'Groq', slug: 'groq', funcao: 'texto', prioridade: 10, ativo: true, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'GROQ_API_KEY', notas: 'Primeiro: rápido no teste ao vivo de 2026-12-28.' },
  { nome: 'Kafox', slug: 'kafox', funcao: 'texto', prioridade: 20, ativo: true, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'KAFOX_API_KEY', notas: 'Segundo. Quota anunciada em tokens/dia, não pedidos.' },
  { nome: 'OpenRouter', slug: 'openrouter', funcao: 'texto', prioridade: 30, ativo: true, timeoutMs: 12000, atrasoCorridaMs: 3000, quotaDiaria: 50, variavelChave: 'OPENROUTER_API_KEY', notas: 'Reserva :free, 50 pedidos/dia conhecidos.' },
  { nome: 'Groq', slug: 'groq', funcao: 'visao', prioridade: 10, ativo: true, timeoutMs: 15000, atrasoCorridaMs: 3000, variavelChave: 'GROQ_API_KEY', notas: 'Foto-busca.' },
  { nome: 'Kafox', slug: 'kafox', funcao: 'visao', prioridade: 20, ativo: true, timeoutMs: 15000, atrasoCorridaMs: 3000, variavelChave: 'KAFOX_API_KEY', notas: 'Foto-busca, reserva.' },
  { nome: 'OpenRouter', slug: 'openrouter', funcao: 'visao', prioridade: 30, ativo: true, timeoutMs: 15000, atrasoCorridaMs: 3000, quotaDiaria: 50, variavelChave: 'OPENROUTER_API_KEY', notas: 'Foto-busca, última reserva.' },
  { nome: 'Upstash Vector', slug: 'upstash', funcao: 'embeddings', modelo: 'BGE_M3', prioridade: 10, ativo: true, timeoutMs: 12000, atrasoCorridaMs: 0, variavelChave: 'UPSTASH_VECTOR_REST_TOKEN', notas: 'Busca por significado; rota própria.' },
  { nome: 'Cerebras', slug: 'cerebras', funcao: 'texto', prioridade: 40, ativo: false, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'CEREBRAS_API_KEY', notas: 'Sem chave ainda.' },
  { nome: 'Mistral', slug: 'mistral', funcao: 'texto', prioridade: 50, ativo: false, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'MISTRAL_API_KEY', notas: 'Sem chave ainda.' },
  { nome: 'Cloudflare Workers AI', slug: 'cloudflare', funcao: 'texto', prioridade: 60, ativo: false, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'CLOUDFLARE_AI_API_TOKEN', notas: 'Sem chave ainda; precisa também de CLOUDFLARE_ACCOUNT_ID no Worker.' },
]

async function garantirProvedor(payload: Awaited<ReturnType<typeof getPayload>>, dados: (typeof PROVEDORES_IA)[number]) {
  const existente = await payload.find({
    collection: 'ai-providers' as never,
    where: { and: [{ slug: { equals: dados.slug } }, { funcao: { equals: dados.funcao } }] } as never,
    limit: 1,
    overrideAccess: true,
  })
  if (existente.docs.length > 0) {
    console.log(`= ai-providers ${dados.slug}/${dados.funcao} (já existe)`)
    return
  }
  await payload.create({ collection: 'ai-providers' as never, data: dados as never, overrideAccess: true })
  console.log(`+ ai-providers ${dados.slug}/${dados.funcao}`)
}

async function main() {
  const payload = await getPayload({ config: await config })
  for (const provedor of PROVEDORES_IA) await garantirProvedor(payload, provedor)
  for (const c of CATEGORIAS) await garantir(payload, 'categories', c.slug, 'slug', { ...c, ativo: true })
  const planoGratis = await garantir(payload, 'plans', 'gratis', 'slug', { ...PLANOS[0], ativo: true })
  await garantir(payload, 'plans', 'destaque', 'slug', { ...PLANOS[1], ativo: true })
  await garantir(payload, 'users', DEMO.admin.email, 'email', { ...DEMO.admin })
  await garantir(payload, 'users', DEMO.donoA.email, 'email', { ...DEMO.donoA, plano: (planoGratis as { id: string }).id })
  await garantir(payload, 'users', DEMO.donoB.email, 'email', { ...DEMO.donoB, plano: (planoGratis as { id: string }).id })
  await payload.updateGlobal({
    slug: 'definicoes',
    data: {
      nomePlataforma: 'PRODUTO (nome temporário)',
      slogan: 'Lojas de Luanda, a um toque no WhatsApp',
      textoInicialTitulo: 'O que procuras hoje?',
      textoInicialDescricao: 'Pergunta por texto ou voz e encontra lojas perto de ti em Luanda.',
      manutencao: false,
    } as never,
    overrideAccess: true,
  })
  console.log('Seed pronto. Entra em /admin com admin@demo.local (senha de demonstração local).')
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
