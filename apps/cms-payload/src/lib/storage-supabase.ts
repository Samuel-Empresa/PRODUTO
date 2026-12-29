import type { Adapter, GeneratedAdapter } from '@payloadcms/plugin-cloud-storage/types'

/**
 * Fotos no Supabase Storage (gratuito, projeto que já temos) — substitui o
 * Cloudflare R2, que pede verificação por cartão/conta bancária.
 *
 * Sem chaves novas: usa SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, as mesmas
 * que o sync Payload→Supabase já usa. A chave service_role só vive no
 * servidor (Render), nunca no browser/Git/chat.
 *
 * Bucket `produto-fotos` público para LEITURA (fotos do catálogo aparecem no
 * site público); escrita/apagar só com service_role — sem políticas de
 * escrita para anon/authenticated, ninguém de fora consegue enviar fotos.
 * O bucket é criado no arranque (onInit) se ainda não existir; a migração
 * supabase/migrations/0012_storage_fotos.sql faz o mesmo de forma declarativa.
 */

export const BUCKET_FOTOS_DEFEITO = 'produto-fotos'

export type OpcoesStorageSupabase = {
  supabaseUrl?: string
  serviceRoleKey?: string
  bucket?: string
  fetchFn?: typeof fetch
  log?: (mensagem: string) => void
}

export function configStorageSupabase(opcoes: OpcoesStorageSupabase = {}) {
  const supabaseUrl = (opcoes.supabaseUrl ?? process.env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  const serviceRoleKey = opcoes.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  const bucket = opcoes.bucket ?? process.env.SUPABASE_STORAGE_BUCKET ?? BUCKET_FOTOS_DEFEITO
  return { supabaseUrl, serviceRoleKey, bucket, configurado: Boolean(supabaseUrl && serviceRoleKey) }
}

/** URL pública de leitura de uma foto (bucket público, só leitura). */
export function urlPublicaFoto(caminho: string, opcoes: OpcoesStorageSupabase = {}): string {
  const { supabaseUrl, bucket } = configStorageSupabase(opcoes)
  const limpo = caminho.replace(/^\/+/, '')
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${limpo.split('/').map(encodeURIComponent).join('/')}`
}

function cabecalhos(serviceRoleKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    ...extra,
  }
}

async function garantirBucket(opcoes: OpcoesStorageSupabase): Promise<void> {
  const { supabaseUrl, serviceRoleKey, bucket } = configStorageSupabase(opcoes)
  const fetchFn = opcoes.fetchFn ?? fetch
  const log = opcoes.log ?? ((m: string) => console.log(m))
  try {
    const resposta = await fetchFn(`${supabaseUrl}/storage/v1/bucket`, {
      method: 'POST',
      headers: cabecalhos(serviceRoleKey, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: true,
        file_size_limit: 10 * 1024 * 1024,
        allowed_mime_types: ['image/*'],
      }),
    })
    if (resposta.ok) {
      log(`[fotos] bucket Supabase Storage "${bucket}" criado (leitura pública, escrita só servidor).`)
      return
    }
    const texto = await resposta.text().catch(() => '')
    // Já existe (400/409 "already exists") é o caso normal a partir do 2.º arranque.
    if (resposta.status === 400 || resposta.status === 409 || /already exists|duplicate/i.test(texto)) return
    log(`[fotos] aviso: não foi possível confirmar o bucket "${bucket}" (HTTP ${resposta.status}). Uploads podem falhar até ele existir.`)
  } catch (erro) {
    // Não bloquear o arranque do painel por causa do storage: o erro real
    // aparece no primeiro upload e nos logs.
    log(`[fotos] aviso: erro ao confirmar bucket "${bucket}": ${erro instanceof Error ? erro.message : String(erro)}`)
  }
}

/**
 * Adaptador de storage do Payload sobre a API REST do Supabase Storage.
 * Devolve null quando SUPABASE_URL/service_role não estão definidos
 * (prova local: fotos em disco, como antes).
 */
export function supabaseStorageAdapter(opcoes: OpcoesStorageSupabase = {}): Adapter | null {
  const { configurado } = configStorageSupabase(opcoes)
  if (!configurado) return null

  return (): GeneratedAdapter => ({
    name: 'supabase-storage',
    onInit: () => garantirBucket(opcoes),
    generateURL: ({ filename, prefix }) =>
      urlPublicaFoto(prefix ? `${prefix.replace(/\/+$/, '')}/${filename}` : filename, opcoes),
    handleUpload: async ({ file, storageFilePath }) => {
      const { supabaseUrl, serviceRoleKey, bucket } = configStorageSupabase(opcoes)
      const fetchFn = opcoes.fetchFn ?? fetch
      const caminho = storageFilePath.replace(/^\/+/, '')
      const resposta = await fetchFn(
        `${supabaseUrl}/storage/v1/object/${bucket}/${caminho.split('/').map(encodeURIComponent).join('/')}`,
        {
          method: 'POST',
          headers: cabecalhos(serviceRoleKey, {
            'Content-Type': file.mimeType || 'application/octet-stream',
            'x-upsert': 'true',
            'cache-control': 'public, max-age=31536000, immutable',
          }),
          body: new Uint8Array(file.buffer),
        },
      )
      if (!resposta.ok) {
        const texto = await resposta.text().catch(() => '')
        throw new Error(`Upload da foto para o Supabase Storage falhou (HTTP ${resposta.status}): ${texto.slice(0, 200)}`)
      }
    },
    handleDelete: async ({ storageFilePath }) => {
      const { supabaseUrl, serviceRoleKey, bucket } = configStorageSupabase(opcoes)
      const fetchFn = opcoes.fetchFn ?? fetch
      const resposta = await fetchFn(`${supabaseUrl}/storage/v1/object/${bucket}`, {
        method: 'DELETE',
        headers: cabecalhos(serviceRoleKey, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: [storageFilePath.replace(/^\/+/, '')] }),
      })
      if (!resposta.ok) {
        const texto = await resposta.text().catch(() => '')
        throw new Error(`Apagar foto do Supabase Storage falhou (HTTP ${resposta.status}): ${texto.slice(0, 200)}`)
      }
    },
    staticHandler: async (_req, { params }) => {
      // Com disablePayloadAccessControl a URL pública é direta; este handler
      // só serve pedidos antigos /api/media/file/... — redireciona para a
      // leitura pública do bucket.
      const caminho = params.prefix ? `${params.prefix.replace(/\/+$/, '')}/${params.filename}` : params.filename
      return Response.redirect(urlPublicaFoto(caminho, opcoes), 302)
    },
  })
}
