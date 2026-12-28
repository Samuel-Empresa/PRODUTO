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

  console.log(`\n${passaram}/${passaram} testes de sync passaram`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
