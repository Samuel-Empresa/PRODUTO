/**
 * Registo de métricas do negócio em `business_events` (Supabase REST).
 *
 * Conta, de forma agregada e sem identificar ninguém, quantas pessoas
 * viram a página de um negócio ('visualizacao') e quantas tocaram em
 * "Conversar WhatsApp" ('whatsapp') — para o dono ver na área dele
 * (US-012/US-013). Envia-se só { business_id, tipo }: sem IP,
 * user-agent, cookie, identificador de pessoa/dispositivo nem
 * localização. A data é a do servidor (default now()).
 *
 * Política (supabase/migrations/0005): insert público apenas para
 * negócios aprovados+ativos; leitura só dono/admin. Negócios fictícios
 * de exemplo (id não-UUID ou marcados exemplo) nunca geram eventos.
 *
 * Fire-and-forget: nunca bloqueia nem atrasa o clique no WhatsApp e
 * qualquer falha (sem variáveis, migração ainda não aplicada, rede)
 * é silenciosa. Sem PUBLIC_SUPABASE_* configuradas, não faz nada.
 */

export type TipoEventoNegocio = 'whatsapp' | 'visualizacao';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Só ids reais (UUID do Supabase) geram eventos; exemplo/demo não. */
export function idNegocioReal(id: unknown): id is string {
  return typeof id === 'string' && UUID.test(id);
}

// Visualização conta uma vez por página/sessão por negócio (recarregar
// ou o refresh de dados da página não inflaciona). Cliques WhatsApp
// contam por clique: cada toque é uma intenção de contacto.
const visualizacoesRegistadas = new Set<string>();

/**
 * Envia (fire-and-forget) o evento. Devolve true se o pedido foi
 * aceite; false em qualquer falha, sem configuração ou id inválido.
 */
export async function registarEventoNegocio(
  businessId: string,
  tipo: TipoEventoNegocio,
  opcoes: {
    url?: string;
    anonKey?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<boolean> {
  try {
    if (!idNegocioReal(businessId)) return false;
    if (tipo !== 'whatsapp' && tipo !== 'visualizacao') return false;
    if (tipo === 'visualizacao') {
      if (visualizacoesRegistadas.has(businessId)) return false;
      visualizacoesRegistadas.add(businessId);
    }
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const url = (opcoes.url ?? env?.PUBLIC_SUPABASE_URL)?.replace(/\/$/, '');
    const anon = opcoes.anonKey ?? env?.PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return false;
    const fetchImpl = opcoes.fetchImpl ?? fetch;
    const resposta = await fetchImpl(`${url}/rest/v1/business_events`, {
      method: 'POST',
      headers: {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
        'content-type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ business_id: businessId, tipo }),
      keepalive: true,
      signal: AbortSignal.timeout(5000),
    });
    return resposta.ok;
  } catch {
    return false; // silencioso por desenho
  }
}

/**
 * Liga a contagem de cliques WhatsApp: um listener delegado no
 * documento apanha qualquer "Conversar WhatsApp" com
 * data-metrica-whatsapp="<business_id>" (cartões de resultado, listas
 * por bairro/categoria e página do negócio), incluindo HTML inserido
 * depois. Não chama preventDefault: o link abre como sempre.
 */
export function ligarMetricasWhatsApp(raiz: Document = document): void {
  raiz.addEventListener('click', (evento) => {
    const alvo = (evento.target as Element | null)
      ?.closest?.('[data-metrica-whatsapp]');
    const businessId = alvo?.getAttribute('data-metrica-whatsapp');
    if (businessId) void registarEventoNegocio(businessId, 'whatsapp');
  });
}
