/**
 * Sincronização Payload → Supabase.
 *
 * Decisão de arquitetura (ver README): o Supabase continua a ser a fonte de
 * verdade PÚBLICA do catálogo (Astro + Worker IA + RLS leem de lá). O Payload
 * é o painel visual onde admin/donos editam sem código. Quando um negócio ou
 * produto fica publicado + aprovado no Payload, este módulo empurra a cópia
 * pública para as tabelas `businesses`/`products` do Supabase via REST
 * (PostgREST), com a chave service_role SÓ no servidor.
 *
 * Sem SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY: modo simulado — regista no
 * log o que enviaria e devolve { simulado: true }. Nunca bloqueia a gravação
 * no painel: se o Supabase falhar, o erro fica no log para repetir depois
 * (falta registada no README: fila de repetições + estado de sync visível).
 *
 * Ligação entre registos: `supabaseId` no Payload guarda o uuid da linha no
 * Supabase. Na primeira publicação cria a linha e devolve o id para gravar;
 * nas seguintes faz PATCH. Produtos precisam do supabaseId do negócio.
 */

export type ResultadoSync =
  | { ok: true; simulado: true; tabela: string; dados: Record<string, unknown> }
  | { ok: true; simulado: false; tabela: string; supabaseId?: string }
  | { ok: false; simulado: boolean; tabela: string; erro: string }

type FetchFn = typeof fetch

const relId = (v: unknown): string | number | undefined => {
  if (v == null) return undefined
  if (typeof v === 'object') return (v as { id?: string | number }).id
  return v as string | number
}

const relCampo = (v: unknown, campo: string): string | undefined => {
  if (v && typeof v === 'object') {
    const valor = (v as Record<string, unknown>)[campo]
    return typeof valor === 'string' ? valor : undefined
  }
  return undefined
}

/** URL pública da foto (Media populada) ou undefined. */
export const urlFoto = (v: unknown): string | undefined => relCampo(v, 'url')

/** Negócio do Payload → linha `public.businesses` (colunas da migração 0001+0006+0007). */
export function mapearNegocio(doc: Record<string, unknown>): Record<string, unknown> {
  return {
    slug: doc.slug,
    name: doc.nome,
    description: doc.descricao ?? null,
    bairro: doc.bairro ?? null,
    municipio: doc.municipio ?? null,
    endereco: doc.endereco ?? null,
    cidade: 'Luanda',
    horario: doc.horarioTexto ? { texto: doc.horarioTexto } : {},
    whatsapp: doc.whatsapp ?? null,
    telefone: doc.telefone ?? null,
    latitude: doc.latitude ?? null,
    longitude: doc.longitude ?? null,
    condicoes_entrega: doc.condicoesEntrega ?? null,
    condicoes_garantia: doc.condicoesGarantia ?? null,
    promocao: doc.promocao ?? null,
    termos_url: doc.termosUrl ?? null,
    livro_reclamacoes_url: doc.livroReclamacoesUrl ?? null,
    // Foto de capa: coluna ainda não existe no Supabase (falta registada no
    // README — migração foto_url). Vai no payload simulado para ficar visível;
    // no envio real é retirada até a coluna existir (ver COLUNAS_EM_FALTA).
    foto_url: urlFoto(doc.fotoCapa) ?? null,
    video_url: typeof doc.videoUrl === 'string' && doc.videoUrl.trim() ? doc.videoUrl.trim() : null,
    ativo: doc._status === 'published' && doc.estadoModeracao === 'aprovado',
    is_exemplo: false,
    updated_at: new Date().toISOString(),
  }
}

/** Produto do Payload → linha `public.products`. */
export function mapearProduto(
  doc: Record<string, unknown>,
  negocioSupabaseId: string,
): Record<string, unknown> {
  return {
    business_id: negocioSupabaseId,
    tipo: doc.tipo === 'servico' ? 'servico' : 'produto',
    name: doc.nome,
    description: doc.descricao ?? null,
    price_kz: doc.precoKz ?? null,
    stock: doc.stock ?? null,
    unidade: doc.unidade ?? null,
    condicoes: doc.condicoes ?? null,
    foto_url: urlFoto(doc.foto) ?? null,
    ativo: doc._status === 'published' && doc.disponibilidade !== 'oculto',
    is_exemplo: false,
    updated_at: new Date().toISOString(),
  }
}

/** Colunas que o painel já tem mas o Supabase ainda não (migração futura). */
export const COLUNAS_EM_FALTA = ['foto_url', 'video_url'] as const

function semColunasEmFalta(dados: Record<string, unknown>): Record<string, unknown> {
  const copia = { ...dados }
  for (const c of COLUNAS_EM_FALTA) delete copia[c]
  return copia
}

export interface OpcoesSync {
  supabaseUrl?: string
  serviceRoleKey?: string
  fetchFn?: FetchFn
  log?: (msg: string) => void
}

/**
 * Envia (cria ou atualiza) uma linha no Supabase.
 * `supabaseId` presente → PATCH; ausente → POST e devolve o id criado.
 */
export async function enviarParaSupabase(
  tabela: 'businesses' | 'products',
  dados: Record<string, unknown>,
  supabaseId: string | undefined,
  opcoes: OpcoesSync = {},
): Promise<ResultadoSync> {
  const url = opcoes.supabaseUrl ?? process.env.SUPABASE_URL
  const chave = opcoes.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  const log = opcoes.log ?? ((m: string) => console.log(m))

  if (!url || !chave) {
    log(`[sync simulado] ${tabela} ${supabaseId ? `PATCH ${supabaseId}` : 'POST'} ${JSON.stringify(dados)}`)
    return { ok: true, simulado: true, tabela, dados }
  }

  const fetchFn = opcoes.fetchFn ?? fetch
  const base = url.replace(/\/$/, '')
  const destino = supabaseId
    ? `${base}/rest/v1/${tabela}?id=eq.${encodeURIComponent(supabaseId)}`
    : `${base}/rest/v1/${tabela}`
  try {
    const resp = await fetchFn(destino, {
      method: supabaseId ? 'PATCH' : 'POST',
      headers: {
        apikey: chave,
        Authorization: `Bearer ${chave}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(semColunasEmFalta(dados)),
    })
    if (!resp.ok) {
      const texto = await resp.text().catch(() => '')
      return { ok: false, simulado: false, tabela, erro: `HTTP ${resp.status} ${texto.slice(0, 300)}` }
    }
    const linhas = (await resp.json().catch(() => [])) as Array<{ id?: string }>
    return { ok: true, simulado: false, tabela, supabaseId: linhas[0]?.id ?? supabaseId }
  } catch (e) {
    return { ok: false, simulado: false, tabela, erro: e instanceof Error ? e.message : String(e) }
  }
}

/** Desativa a linha pública quando o registo sai do ar / é apagado no painel. */
export async function desativarNoSupabase(
  tabela: 'businesses' | 'products',
  supabaseId: string | undefined,
  opcoes: OpcoesSync = {},
): Promise<ResultadoSync> {
  if (!supabaseId) return { ok: true, simulado: true, tabela, dados: { ativo: false } }
  return enviarParaSupabase(tabela, { ativo: false, updated_at: new Date().toISOString() }, supabaseId, opcoes)
}

export { relId }
