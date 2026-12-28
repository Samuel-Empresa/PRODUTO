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

async function main() {
  const payload = await getPayload({ config: await config })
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
