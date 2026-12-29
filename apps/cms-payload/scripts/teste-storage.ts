/**
 * Teste do storage de fotos no Supabase Storage sem segredo real:
 * adaptador contra fetch falso (mock) — criar bucket, upload, URL pública,
 * apagar, erro HTTP e modo sem chaves (disco local).
 * Corre com: npm run test:storage
 */
import assert from 'node:assert/strict'

import { configStorageSupabase, supabaseStorageAdapter, urlPublicaFoto } from '../src/lib/storage-supabase'

let passaram = 0
const ok = (nome: string) => {
  passaram++
  console.log(`ok ${passaram} - ${nome}`)
}

const BASE = { supabaseUrl: 'https://exemplo.supabase.co/', serviceRoleKey: 'chave-falsa-de-teste' }

async function main() {
  // Sem chaves: sem adaptador (prova local continua em disco).
  assert.equal(supabaseStorageAdapter({ supabaseUrl: '', serviceRoleKey: '' }), null)
  assert.equal(configStorageSupabase({ supabaseUrl: '', serviceRoleKey: '' }).configurado, false)
  ok('sem SUPABASE_URL/service_role: adaptador desligado, fotos em disco local')

  // Bucket por defeito e URL pública de leitura.
  assert.equal(configStorageSupabase(BASE).bucket, 'produto-fotos')
  assert.equal(
    urlPublicaFoto('arroz 1kg.png', BASE),
    'https://exemplo.supabase.co/storage/v1/object/public/produto-fotos/arroz%201kg.png',
  )
  ok('bucket produto-fotos por defeito; URL pública de leitura montada')

  const pedidos: Array<{ url: string; init: RequestInit }> = []
  const fetchFalso = (async (url: string, init: RequestInit) => {
    pedidos.push({ url, init })
    if (url.endsWith('/storage/v1/bucket')) return new Response('{"name":"produto-fotos"}', { status: 200 })
    if (init.method === 'DELETE') return new Response('[]', { status: 200 })
    return new Response('{"Key":"produto-fotos/arroz.png"}', { status: 200 })
  }) as typeof fetch

  const adapter = supabaseStorageAdapter({ ...BASE, fetchFn: fetchFalso, log: () => {} })
  assert.ok(adapter)
  const gerado = adapter({ collection: { slug: 'media' } as never })
  assert.equal(gerado.name, 'supabase-storage')

  await gerado.onInit?.()
  assert.equal(pedidos[0].url, 'https://exemplo.supabase.co/storage/v1/bucket')
  const corpoBucket = JSON.parse(String(pedidos[0].init.body))
  assert.equal(corpoBucket.id, 'produto-fotos')
  assert.equal(corpoBucket.public, true)
  assert.deepEqual(corpoBucket.allowed_mime_types, ['image/*'])
  const headersBucket = pedidos[0].init.headers as Record<string, string>
  assert.equal(headersBucket.Authorization, 'Bearer chave-falsa-de-teste')
  ok('onInit cria bucket público de leitura, só imagens, com service_role')

  await gerado.handleUpload({
    clientUploadContext: undefined,
    collection: { slug: 'media' } as never,
    data: {},
    file: { buffer: Buffer.from('foto-falsa'), filename: 'arroz.png', filesize: 10, mimeType: 'image/png' },
    req: {} as never,
    storageFilePath: 'arroz.png',
  })
  assert.equal(pedidos[1].url, 'https://exemplo.supabase.co/storage/v1/object/produto-fotos/arroz.png')
  assert.equal(pedidos[1].init.method, 'POST')
  const headersUpload = pedidos[1].init.headers as Record<string, string>
  assert.equal(headersUpload['Content-Type'], 'image/png')
  assert.equal(headersUpload['x-upsert'], 'true')
  assert.equal(headersUpload.apikey, 'chave-falsa-de-teste')
  ok('upload POST para o bucket com service_role, tipo e upsert')

  assert.equal(
    await gerado.generateURL?.({ collection: { slug: 'media' } as never, data: {}, filename: 'arroz.png' }),
    'https://exemplo.supabase.co/storage/v1/object/public/produto-fotos/arroz.png',
  )
  ok('generateURL devolve URL pública direta (catálogo não passa pelo painel)')

  await gerado.handleDelete({
    collection: { slug: 'media' } as never,
    doc: { id: 1, filename: 'arroz.png' } as never,
    filename: 'arroz.png',
    req: {} as never,
    storageFilePath: 'arroz.png',
  })
  assert.equal(pedidos[2].url, 'https://exemplo.supabase.co/storage/v1/object/produto-fotos')
  assert.equal(pedidos[2].init.method, 'DELETE')
  assert.deepEqual(JSON.parse(String(pedidos[2].init.body)), { prefixes: ['arroz.png'] })
  ok('apagar DELETE com o caminho certo')

  // Bucket já existente não é erro; falha de rede no arranque não bloqueia.
  const jaExiste = supabaseStorageAdapter({
    ...BASE,
    log: () => {},
    fetchFn: (async () => new Response('{"error":"Bucket already exists"}', { status: 400 })) as typeof fetch,
  })
  await jaExiste?.({ collection: { slug: 'media' } as never }).onInit?.()
  const semRede = supabaseStorageAdapter({
    ...BASE,
    log: () => {},
    fetchFn: (async () => {
      throw new Error('rede em baixo')
    }) as typeof fetch,
  })
  await semRede?.({ collection: { slug: 'media' } as never }).onInit?.()
  ok('bucket já existente e falha de rede no arranque não bloqueiam o painel')

  // Erro HTTP no upload é devolvido, não escondido.
  const falhou = supabaseStorageAdapter({
    ...BASE,
    fetchFn: (async () => new Response('{"error":"Payload too large"}', { status: 413 })) as typeof fetch,
  })
  assert.ok(falhou)
  await assert.rejects(
    async () => falhou({ collection: { slug: 'media' } as never }).handleUpload({
      clientUploadContext: undefined,
      collection: { slug: 'media' } as never,
      data: {},
      file: { buffer: Buffer.from('x'), filename: 'grande.png', filesize: 1, mimeType: 'image/png' },
      req: {} as never,
      storageFilePath: 'grande.png',
    }),
    /HTTP 413/,
  )
  ok('erro de upload é devolvido com HTTP (não escondido)')

  console.log(`\n${passaram}/${passaram} testes de storage passaram`)
}

main().catch((erro) => {
  console.error(erro)
  process.exit(1)
})
