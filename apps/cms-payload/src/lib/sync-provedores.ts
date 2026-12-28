/**
 * Gestor de provedores de IA — lado do painel.
 *
 * O Payload é onde Samuel/equipa gerem o registo (prioridade, modelo,
 * ativo, timeout, atraso de corrida, quota). Ao gravar, a linha é empurrada
 * para `public.ai_providers` no Supabase, que é onde o Worker a lê.
 * Chaves NUNCA passam por aqui: só o nome da variável onde a chave vive
 * no Worker. Sem SUPABASE_URL/service_role ou sem a migração 0010 aplicada,
 * o sync falha em log e nunca bloqueia a gravação no painel.
 *
 * A saúde/uso lê `ai_provider_events` (contabilidade do Worker: sem
 * perguntas, respostas nem dados pessoais) e resume por provedor/função.
 */

export interface RegistoProvedor {
  slug: string
  nome: string
  funcao: 'texto' | 'visao' | 'embeddings'
  modelo?: string | null
  prioridade: number
  ativo: boolean
  timeoutMs: number
  atrasoCorridaMs: number
  quotaDiaria?: number | null
  variavelChave?: string | null
  notas?: string | null
}

export interface EventoUso {
  provedor: string
  funcao: string
  sucesso: boolean
  estado_http?: number | null
  erro_tipo?: string | null
  latencia_ms?: number | null
  criado_em?: string
}

export interface SaudeProvedor {
  slug: string
  nome: string
  funcao: string
  ativo: boolean
  pedidosHoje: number
  sucessos: number
  falhas: number
  latenciaMediaMs: number | null
  quotaDiaria: number | null
  quotaRestante: number | null
}

/** Documento do Payload → linha `public.ai_providers`. Sem chaves, nunca. */
export function mapearProvedor(doc: Record<string, unknown>): Record<string, unknown> {
  return {
    slug: doc.slug,
    nome: doc.nome,
    funcao: doc.funcao,
    modelo: typeof doc.modelo === 'string' && doc.modelo.trim() ? doc.modelo.trim() : null,
    prioridade: typeof doc.prioridade === 'number' ? doc.prioridade : 100,
    ativo: doc.ativo !== false,
    timeout_ms: typeof doc.timeoutMs === 'number' ? doc.timeoutMs : 12000,
    atraso_corrida_ms: typeof doc.atrasoCorridaMs === 'number' ? doc.atrasoCorridaMs : 3000,
    quota_diaria: typeof doc.quotaDiaria === 'number' ? doc.quotaDiaria : null,
    variavel_chave:
      typeof doc.variavelChave === 'string' && /^[A-Z][A-Z0-9_]{2,60}$/.test(doc.variavelChave)
        ? doc.variavelChave
        : null,
    notas: typeof doc.notas === 'string' ? doc.notas : '',
    updated_at: new Date().toISOString(),
  }
}

export interface OpcoesSyncProvedor {
  supabaseUrl?: string
  serviceRoleKey?: string
  fetchFn?: typeof fetch
  log?: (msg: string) => void
}

export type ResultadoSyncProvedor =
  | { ok: true; simulado: boolean }
  | { ok: false; simulado: boolean; erro: string }

/** Upsert por (slug, funcao). Best-effort: erro fica no log, painel grava. */
export async function enviarProvedorParaSupabase(
  doc: Record<string, unknown>,
  opcoes: OpcoesSyncProvedor = {},
): Promise<ResultadoSyncProvedor> {
  const url = opcoes.supabaseUrl ?? process.env.SUPABASE_URL
  const chave = opcoes.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  const log = opcoes.log ?? ((m: string) => console.log(m))
  const linha = mapearProvedor(doc)
  if (!url || !chave) {
    log(`[sync provedor simulado] ${linha.slug}/${linha.funcao} ${JSON.stringify(linha)}`)
    return { ok: true, simulado: true }
  }
  const fetchFn = opcoes.fetchFn ?? fetch
  try {
    const resp = await fetchFn(
      `${url.replace(/\/$/, '')}/rest/v1/ai_providers?on_conflict=slug,funcao`,
      {
        method: 'POST',
        headers: {
          apikey: chave,
          Authorization: `Bearer ${chave}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(linha),
      },
    )
    if (!resp.ok) {
      const texto = await resp.text().catch(() => '')
      return {
        ok: false,
        simulado: false,
        erro: `HTTP ${resp.status} ${texto.slice(0, 200)} (migração 0010 aplicada?)`,
      }
    }
    return { ok: true, simulado: false }
  } catch (e) {
    return { ok: false, simulado: false, erro: e instanceof Error ? e.message : String(e) }
  }
}

/** Resumo de saúde por provedor/função a partir dos eventos de hoje. */
export function resumirSaude(
  registos: Array<Partial<RegistoProvedor> & { slug: string; funcao: string }>,
  eventos: EventoUso[],
): SaudeProvedor[] {
  return registos.map((registo) => {
    const doProvedor = eventos.filter(
      (e) => e.provedor === registo.slug && e.funcao === registo.funcao,
    )
    const sucessos = doProvedor.filter((e) => e.sucesso)
    // Cancelado após vitória consumiu pedido (conta para quota) mas não é
    // falha do provedor.
    const falhas = doProvedor.filter(
      (e) => !e.sucesso && e.erro_tipo !== 'cancelado_apos_vitoria',
    ).length
    const latencias = sucessos
      .map((e) => e.latencia_ms)
      .filter((n): n is number => typeof n === 'number')
    const quota = typeof registo.quotaDiaria === 'number' ? registo.quotaDiaria : null
    return {
      slug: registo.slug,
      nome: registo.nome ?? registo.slug,
      funcao: registo.funcao,
      ativo: registo.ativo !== false,
      pedidosHoje: doProvedor.length,
      sucessos: sucessos.length,
      falhas,
      latenciaMediaMs: latencias.length
        ? Math.round(latencias.reduce((a, b) => a + b, 0) / latencias.length)
        : null,
      quotaDiaria: quota,
      quotaRestante: quota == null ? null : Math.max(0, quota - doProvedor.length),
    }
  })
}

/** Início do dia em Luanda (UTC+1) em ISO, para filtrar eventos de hoje. */
export function inicioDiaLuandaIso(agora = new Date()): string {
  const luanda = new Date(agora.getTime() + 3_600_000)
  const inicio =
    Date.UTC(luanda.getUTCFullYear(), luanda.getUTCMonth(), luanda.getUTCDate()) - 3_600_000
  return new Date(inicio).toISOString()
}

export interface SaudeGestor {
  disponivel: boolean
  motivo?: string
  linhas: SaudeProvedor[]
}

/**
 * Lê registo + eventos de hoje do Supabase para a vista de saúde.
 * Indisponível (sem env/migração) devolve disponivel:false com o motivo —
 * a vista mostra isso honestamente em vez de números inventados.
 */
export async function lerSaudeGestor(opcoes: OpcoesSyncProvedor = {}): Promise<SaudeGestor> {
  const url = opcoes.supabaseUrl ?? process.env.SUPABASE_URL
  const chave = opcoes.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !chave) {
    return {
      disponivel: false,
      motivo: 'Supabase não ligado a este painel (SUPABASE_URL/service_role por definir).',
      linhas: [],
    }
  }
  const fetchFn = opcoes.fetchFn ?? fetch
  const base = url.replace(/\/$/, '')
  const headers = { apikey: chave, Authorization: `Bearer ${chave}` }
  try {
    const [respRegisto, respEventos] = await Promise.all([
      fetchFn(
        `${base}/rest/v1/ai_providers?select=slug,nome,funcao,prioridade,ativo,quota_diaria&order=funcao.asc,prioridade.asc`,
        { headers },
      ),
      fetchFn(
        `${base}/rest/v1/ai_provider_events?select=provedor,funcao,sucesso,estado_http,erro_tipo,latencia_ms,criado_em&criado_em=gte.${encodeURIComponent(inicioDiaLuandaIso())}&limit=5000`,
        { headers },
      ),
    ])
    if (!respRegisto.ok || !respEventos.ok) {
      return {
        disponivel: false,
        motivo:
          'Tabelas do gestor ainda não existem no Supabase — falta aprovar e aplicar a migração 0010 (em lote com a 0009).',
        linhas: [],
      }
    }
    const registosBrutos = (await respRegisto.json()) as Array<Record<string, unknown>>
    const eventos = (await respEventos.json()) as EventoUso[]
    const registos = registosBrutos.map((r) => ({
      slug: String(r.slug),
      nome: String(r.nome ?? r.slug),
      funcao: String(r.funcao) as RegistoProvedor['funcao'],
      ativo: r.ativo !== false,
      prioridade: typeof r.prioridade === 'number' ? r.prioridade : 100,
      timeoutMs: 12000,
      atrasoCorridaMs: 3000,
      quotaDiaria: typeof r.quota_diaria === 'number' ? r.quota_diaria : null,
    }))
    return { disponivel: true, linhas: resumirSaude(registos, eventos) }
  } catch {
    return { disponivel: false, motivo: 'Não foi possível ler a saúde dos provedores agora.', linhas: [] }
  }
}
