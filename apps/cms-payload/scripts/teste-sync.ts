/**
 * Teste do sync Payload → Supabase sem segredo real:
 * mapeamento + modo simulado + envio real contra fetch falso (mock).
 * Corre com: npm run test:sync
 */
import assert from 'node:assert/strict'

import {
  COLUNAS_EM_FALTA,
  desativarNoSupabase,
  enviarParaSupabase,
  mapearNegocio,
  mapearProduto,
} from '../src/lib/sync-supabase'
import {
  enviarProvedorParaSupabase,
  lerSaudeGestor,
  mapearProvedor,
  resumirSaude,
} from '../src/lib/sync-provedores'

let passaram = 0
const ok = (nome: string) => {
  passaram++
  console.log(`ok ${passaram} - ${nome}`)
}

async function main() {
  const negocio = mapearNegocio({
    nome: 'Mercearia do Sapú',
    slug: 'mercearia-do-sapu',
    descricao: 'Arroz, óleo e mais',
    bairro: 'Sapú 2',
    municipio: 'Kilamba Kiaxi',
    whatsapp: '+244 900 000 001',
    fotoCapa: { url: '/api/media/file/capa.png' },
    _status: 'published',
    estadoModeracao: 'aprovado',
  })
  assert.equal(negocio.name, 'Mercearia do Sapú')
  assert.equal(negocio.ativo, true)
  assert.equal(negocio.foto_url, '/api/media/file/capa.png')
  ok('mapearNegocio: publicado+aprovado fica ativo, foto mapeada')

  const rascunho = mapearNegocio({ nome: 'X', slug: 'x', _status: 'draft', estadoModeracao: 'aprovado' })
  assert.equal(rascunho.ativo, false)
  ok('mapearNegocio: rascunho não fica ativo no Supabase')

  const produto = mapearProduto(
    { nome: 'Arroz 1 kg', precoKz: 750, stock: 10, unidade: 'kg', _status: 'published', disponibilidade: 'mostrar', foto: { url: '/api/media/file/arroz.png' } },
    'uuid-negocio',
  )
  assert.equal(produto.business_id, 'uuid-negocio')
  assert.equal(produto.price_kz, 750)
  assert.equal(produto.ativo, true)
  ok('mapearProduto: preço KZ, stock e negócio ligados')

  const simulado = await enviarParaSupabase('businesses', negocio, undefined, {
    supabaseUrl: '',
    serviceRoleKey: '',
    log: () => {},
  })
  assert.equal(simulado.ok, true)
  assert.equal(simulado.simulado, true)
  ok('sem chaves: modo simulado, não bloqueia nem inventa envio')

  // Envio "real" contra fetch falso: confirma método, URL, headers e que
  // foto_url (coluna ainda inexistente) NÃO vai no corpo.
  const pedidos: Array<{ url: string; init: RequestInit }> = []
  const fetchFalso = (async (url: string, init: RequestInit) => {
    pedidos.push({ url, init })
    return new Response(JSON.stringify([{ id: 'uuid-criado' }]), { status: 201 })
  }) as typeof fetch
  const criado = await enviarParaSupabase('products', produto, undefined, {
    supabaseUrl: 'https://exemplo.supabase.co',
    serviceRoleKey: 'chave-falsa-de-teste',
    fetchFn: fetchFalso,
  })
  assert.equal(criado.ok, true)
  if (criado.ok && !criado.simulado) assert.equal(criado.supabaseId, 'uuid-criado')
  assert.equal(pedidos[0].url, 'https://exemplo.supabase.co/rest/v1/products')
  assert.equal(pedidos[0].init.method, 'POST')
  const corpo = JSON.parse(String(pedidos[0].init.body))
  assert.equal(corpo.price_kz, 750)
  for (const c of COLUNAS_EM_FALTA) assert.equal(c in corpo, false, `${c} não devia ir`)
  ok('POST cria linha e devolve id; colunas em falta ficam de fora')

  const atualizado = await enviarParaSupabase('products', { ...produto, price_kz: 800 }, 'uuid-criado', {
    supabaseUrl: 'https://exemplo.supabase.co',
    serviceRoleKey: 'chave-falsa-de-teste',
    fetchFn: fetchFalso,
  })
  assert.equal(atualizado.ok, true)
  assert.equal(pedidos[1].init.method, 'PATCH')
  assert.match(pedidos[1].url, /id=eq\.uuid-criado/)
  ok('com supabaseId: PATCH na linha certa (editar preço)')

  const falhou = await enviarParaSupabase('businesses', negocio, undefined, {
    supabaseUrl: 'https://exemplo.supabase.co',
    serviceRoleKey: 'chave-falsa-de-teste',
    fetchFn: (async () => new Response('erro', { status: 500 })) as typeof fetch,
  })
  assert.equal(falhou.ok, false)
  ok('erro do Supabase é devolvido (não escondido, não bloqueia o painel)')

  const desativado = await desativarNoSupabase('products', undefined, { log: () => {} })
  assert.equal(desativado.ok, true)
  ok('desativar sem supabaseId é no-op seguro')

  // --- Gestor de provedores de IA ---
  const provedor = mapearProvedor({
    nome: 'Groq', slug: 'groq', funcao: 'texto', prioridade: 10, ativo: true,
    timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'GROQ_API_KEY',
  })
  assert.equal(provedor.variavel_chave, 'GROQ_API_KEY')
  assert.equal(provedor.quota_diaria, null)
  assert.ok(!JSON.stringify(provedor).includes('chave-'))
  ok('mapearProvedor: só nome da variável, nunca valor de chave')

  const pedidosProv: Array<{ url: string; init: RequestInit }> = []
  const syncProv = await enviarProvedorParaSupabase(
    { nome: 'OpenRouter', slug: 'openrouter', funcao: 'texto', prioridade: 30, ativo: true, quotaDiaria: 50, variavelChave: 'OPENROUTER_API_KEY' },
    {
      supabaseUrl: 'https://exemplo.supabase.co',
      serviceRoleKey: 'chave-falsa-de-teste',
      fetchFn: (async (url: string, init: RequestInit) => {
        pedidosProv.push({ url, init })
        return new Response(null, { status: 201 })
      }) as typeof fetch,
    },
  )
  assert.equal(syncProv.ok, true)
  assert.match(pedidosProv[0].url, /ai_providers\?on_conflict=slug,funcao/)
  assert.equal(JSON.parse(String(pedidosProv[0].init.body)).quota_diaria, 50)
  ok('sync provedor: upsert por slug+funcao no Supabase')

  const saude = resumirSaude(
    [{ slug: 'openrouter', nome: 'OpenRouter', funcao: 'texto', ativo: true, prioridade: 30, timeoutMs: 12000, atrasoCorridaMs: 3000, quotaDiaria: 50 }],
    [
      { provedor: 'openrouter', funcao: 'texto', sucesso: true, latencia_ms: 1000 },
      { provedor: 'openrouter', funcao: 'texto', sucesso: true, latencia_ms: 3000 },
      { provedor: 'openrouter', funcao: 'texto', sucesso: false, erro_tipo: 'http_429', estado_http: 429 },
      { provedor: 'openrouter', funcao: 'texto', sucesso: false, erro_tipo: 'cancelado_apos_vitoria' },
      { provedor: 'groq', funcao: 'texto', sucesso: true, latencia_ms: 500 },
    ],
  )
  assert.equal(saude[0].pedidosHoje, 4)
  assert.equal(saude[0].sucessos, 2)
  assert.equal(saude[0].falhas, 1) // cancelado não é falha do provedor
  assert.equal(saude[0].latenciaMediaMs, 2000)
  assert.equal(saude[0].quotaRestante, 46)
  ok('resumirSaude: pedidos/sucessos/falhas/latência/quota restante')

  const semMigracao = await lerSaudeGestor({
    supabaseUrl: 'https://exemplo.supabase.co',
    serviceRoleKey: 'chave-falsa-de-teste',
    fetchFn: (async () => new Response('{}', { status: 404 })) as typeof fetch,
  })
  assert.equal(semMigracao.disponivel, false)
  assert.match(semMigracao.motivo ?? '', /0010/)
  ok('saúde sem migração 0010: indisponível honesto, sem números inventados')

  console.log(`\n${passaram}/${passaram} testes de sync passaram`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
