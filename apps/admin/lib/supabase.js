// Cliente Supabase mínimo via REST (Auth + PostgREST), sem SDK.
// Variáveis públicas: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.
// Sem variáveis → modo demo (dados fictícios, ver lib/dados.js).

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const MODO_DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

const CHAVE_SESSAO = 'produto-admin-sessao';

export function sessaoAtual() {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch { return null; }
}

export async function entrar(email, senha) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.error_description || dados.msg || 'Login falhou.');
  const sessao = {
    accessToken: dados.access_token,
    email: dados.user?.email ?? email,
    expiraEm: Date.now() + (dados.expires_in ?? 3600) * 1000,
  };
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
  return sessao;
}

export function sair() {
  localStorage.removeItem(CHAVE_SESSAO);
}

// PostgREST: rest('businesses?select=*&order=created_at.desc')
export async function rest(caminho, { metodo = 'GET', corpo } = {}) {
  const sessao = sessaoAtual();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${sessao?.accessToken ?? SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) {
    const erro = await r.json().catch(() => ({}));
    throw new Error(erro.message || `Erro ${r.status} ao falar com o servidor.`);
  }
  return r.status === 204 ? null : r.json();
}
