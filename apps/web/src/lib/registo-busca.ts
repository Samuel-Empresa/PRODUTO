/**
 * Registo agregado de buscas em `search_history` (Supabase REST).
 *
 * Só se envia a consulta normalizada + contagem de resultados. Sem dados
 * pessoais: emails, URLs e números de telefone escritos na consulta são
 * apagados antes de normalizar, e não se envia IP, identificador de
 * utilizador/dispositivo, localização nem cookies. Serve para saber o que
 * as pessoas procuram e não encontram (prioridades de captura de negócios).
 *
 * Política actual (supabase/migrations/0002): insert permitido a
 * anon/authenticated com query <= 200 caracteres; leitura só admin.
 * Se o RLS recusar ou a rede falhar, falha em silêncio — nunca quebra a UX.
 */

const MAX_QUERY = 120; // abaixo do limite de 200 da tabela

/** Normaliza e limpa a consulta para registo agregado. '' = não registar. */
export function normalizarConsultaAgregada(consulta: string): string {
  const limpa = consulta
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, ' ') // emails
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ') // URLs
    // Telefones: sequências longas de dígitos (com +, espaços ou traços).
    // Preços curtos ("750kz", "150 mil") ficam — são o sinal útil.
    .replace(/\+?\d[\d\s-]{7,}\d/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY)
    .trim();
  // Consultas demasiado curtas/genéricas não dizem nada e só fazem ruído.
  return limpa.length >= 3 ? limpa : '';
}

const jaRegistadas = new Set<string>();

/**
 * Envia (fire-and-forget) a busca agregada. Devolve true se o pedido foi
 * aceite; false em qualquer falha ou se não houver configuração. A mesma
 * consulta normalizada só se regista uma vez por sessão/página.
 */
export async function registarBuscaAgregada(
  consulta: string,
  numeroResultados: number,
  opcoes: {
    url?: string;
    anonKey?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<boolean> {
  try {
    const query = normalizarConsultaAgregada(consulta);
    if (!query || jaRegistadas.has(query)) return false;
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const url = (opcoes.url ?? env?.PUBLIC_SUPABASE_URL)?.replace(/\/$/, '');
    const anon = opcoes.anonKey ?? env?.PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return false;
    jaRegistadas.add(query);
    const fetchImpl = opcoes.fetchImpl ?? fetch;
    const resposta = await fetchImpl(`${url}/rest/v1/search_history`, {
      method: 'POST',
      headers: {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
        'content-type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        query,
        resultados: Math.max(0, Math.floor(numeroResultados) || 0),
      }),
      keepalive: true,
      signal: AbortSignal.timeout(5000),
    });
    return resposta.ok;
  } catch {
    return false; // silencioso por desenho
  }
}
