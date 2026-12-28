import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionBeforeChangeHook } from 'payload'

import { ehAdmin } from './acesso'
import { desativarNoSupabase, enviarParaSupabase, mapearNegocio, mapearProduto, relId } from './sync-supabase'

/** Gera slug simples a partir do nome quando o dono não o preenche. */
export const slugDoNome = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'sem-nome'

export const preencherSlug: CollectionBeforeChangeHook = ({ data }) => {
  if (data && !data.slug && typeof data.nome === 'string') data.slug = slugDoNome(data.nome)
  return data
}

/**
 * Negócio novo criado por um dono nasce dele, em análise e sem destaque —
 * o dono nunca se auto-aprova (mesma regra do trigger no Supabase).
 */
export const negocioNovoDoDono: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  if (!data) return data
  if (operation === 'create' && req.user && !ehAdmin(req.user as never)) {
    data.dono = req.user.id
    data.estadoModeracao = 'em-analise'
    data.destaque = false
    delete data.supabaseId
  }
  return data
}

/**
 * Produto: o dono é sempre o dono do negócio. Um dono não consegue pendurar
 * produtos no negócio de outro (verifica no servidor antes de gravar).
 */
export const produtoDoDono: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  const negocioId = relId(data.negocio) ?? relId(originalDoc?.negocio)
  if (negocioId != null) {
    const negocio = await req.payload.findByID({
      collection: 'businesses',
      id: negocioId,
      depth: 0,
      overrideAccess: true, // leitura interna só para confirmar o dono
      req,
    })
    const donoNegocio = relId((negocio as unknown as Record<string, unknown>)?.dono)
    if (req.user && !ehAdmin(req.user as never) && String(donoNegocio) !== String(req.user.id)) {
      throw new Error('Este negócio não é teu. Só podes gerir produtos dos teus negócios.')
    }
    data.dono = donoNegocio
  }
  if (operation === 'create' && req.user && !ehAdmin(req.user as never)) {
    data.destaque = false
    delete data.supabaseId
  }
  return data
}

/** Foto nova fica ligada a quem a enviou (para o dono só mexer nas suas). */
export const fotoDoDono: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  if (data && operation === 'create' && req.user && !ehAdmin(req.user as never)) {
    data.dono = req.user.id
  }
  return data
}

const publicadoEAprovado = (doc: Record<string, unknown>): boolean =>
  doc._status === 'published' && doc.estadoModeracao === 'aprovado'

/**
 * Depois de gravar um negócio: se está publicado+aprovado, empurra para o
 * Supabase; se saiu do ar, desativa lá. Erros de sync não bloqueiam o painel.
 * `context.syncSupabase` evita ciclos quando gravamos o supabaseId de volta.
 */
export const syncNegocio: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.syncSupabase) return doc
  const d = doc as Record<string, unknown>
  try {
    if (publicadoEAprovado(d)) {
      // Foto populada para o URL ir no sync
      const completo = await req.payload.findByID({
        collection: 'businesses',
        id: d.id as string,
        depth: 1,
        overrideAccess: true,
        req,
      })
      const r = await enviarParaSupabase('businesses', mapearNegocio(completo as never), (d.supabaseId as string) || undefined)
      if (!r.ok) req.payload.logger.error(`[sync] negócio ${d.id}: ${r.erro}`)
      else if (!r.simulado && r.supabaseId && r.supabaseId !== d.supabaseId) {
        await req.payload.update({
          collection: 'businesses',
          id: d.id as string,
          data: { supabaseId: r.supabaseId },
          overrideAccess: true,
          context: { syncSupabase: true },
          req,
        })
      }
    } else if (d.supabaseId) {
      const r = await desativarNoSupabase('businesses', d.supabaseId as string)
      if (!r.ok) req.payload.logger.error(`[sync] desativar negócio ${d.id}: ${r.erro}`)
    }
  } catch (e) {
    req.payload.logger.error(`[sync] negócio ${d.id}: ${e instanceof Error ? e.message : String(e)}`)
  }
  return doc
}

export const syncProduto: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.syncSupabase) return doc
  const d = doc as Record<string, unknown>
  try {
    if (d._status === 'published') {
      const completo = (await req.payload.findByID({
        collection: 'products',
        id: d.id as string,
        depth: 1,
        overrideAccess: true,
        req,
      })) as unknown as Record<string, unknown>
      const negocio = completo.negocio as Record<string, unknown> | undefined
      const negocioSupabaseId = negocio?.supabaseId as string | undefined
      if (!negocioSupabaseId) {
        if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
          // Modo simulado: mostra também o produto que seria enviado.
          await enviarParaSupabase(
            'products',
            mapearProduto(completo, '(id do negócio no Supabase)'),
            (d.supabaseId as string) || undefined,
          )
          return doc
        }
        req.payload.logger.warn(
          `[sync] produto ${d.id} publicado mas o negócio ainda não está no Supabase (publica/aprova o negócio primeiro).`,
        )
        return doc
      }
      const r = await enviarParaSupabase(
        'products',
        mapearProduto(completo, negocioSupabaseId),
        (d.supabaseId as string) || undefined,
      )
      if (!r.ok) req.payload.logger.error(`[sync] produto ${d.id}: ${r.erro}`)
      else if (!r.simulado && r.supabaseId && r.supabaseId !== d.supabaseId) {
        await req.payload.update({
          collection: 'products',
          id: d.id as string,
          data: { supabaseId: r.supabaseId },
          overrideAccess: true,
          context: { syncSupabase: true },
          req,
        })
      }
    } else if (d.supabaseId) {
      const r = await desativarNoSupabase('products', d.supabaseId as string)
      if (!r.ok) req.payload.logger.error(`[sync] desativar produto ${d.id}: ${r.erro}`)
    }
  } catch (e) {
    req.payload.logger.error(`[sync] produto ${d.id}: ${e instanceof Error ? e.message : String(e)}`)
  }
  return doc
}

export const syncApagarNegocio: CollectionAfterDeleteHook = async ({ doc }) => {
  const d = doc as Record<string, unknown>
  if (d.supabaseId) await desativarNoSupabase('businesses', d.supabaseId as string)
  return doc
}

export const syncApagarProduto: CollectionAfterDeleteHook = async ({ doc }) => {
  const d = doc as Record<string, unknown>
  if (d.supabaseId) await desativarNoSupabase('products', d.supabaseId as string)
  return doc
}
