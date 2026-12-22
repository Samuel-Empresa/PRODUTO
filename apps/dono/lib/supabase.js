// Cliente Supabase mínimo via REST (Auth + PostgREST), sem SDK.
// Mesmo padrão do apps/admin. Variáveis públicas:
// NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.
// Sem variáveis → modo demo (dados fictícios, ver lib/dados.js).
// Nunca service_role no browser: o dono usa o seu JWT e a RLS
// (owner_id = auth.uid()) decide o que ele pode ver/gere.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const MODO_DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

const CHAVE_SESSAO = 'produto-dono-sessao';

export function sessaoAtual() {
  if (typeof window === 'undefined') return null;
  try {
    const sessao = JSON.parse(localStorage.getItem(CHAVE_SESSAO));
    if (sessao?.expiraEm && sessao.expiraEm < Date.now()) return null;
    return sessao;
  } catch { return null; }
}

export async function entrar(email, senha) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(dados.error_description || dados.msg
      || 'Não foi possível entrar. Confirma o email e a senha.');
  }
  const sessao = {
    accessToken: dados.access_token,
    userId: dados.user?.id ?? null,
    email: dados.user?.email ?? email,
    expiraEm: Date.now() + (dados.expires_in ?? 3600) * 1000,
  };
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
  return sessao;
}

// Criar conta do dono (Supabase Auth). Se a confirmação por email
// estiver ativa no projeto, a resposta vem sem sessão: avisar.
export async function criarConta(email, senha) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(dados.error_description || dados.msg
      || 'Não foi possível criar a conta. Tenta outro email.');
  }
  if (!dados.access_token) {
    return { precisaConfirmarEmail: true };
  }
  const sessao = {
    accessToken: dados.access_token,
    userId: dados.user?.id ?? null,
    email: dados.user?.email ?? email,
    expiraEm: Date.now() + (dados.expires_in ?? 3600) * 1000,
  };
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
  return { sessao };
}

export function sair() {
  localStorage.removeItem(CHAVE_SESSAO);
}

// uid do dono autenticado (para filtrar owner_id; a RLS impõe na mesma).
export async function meuId() {
  const sessao = sessaoAtual();
  if (sessao?.userId) return sessao.userId;
  if (!sessao) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${sessao.accessToken}` },
  });
  if (!r.ok) return null;
  const utilizador = await r.json().catch(() => ({}));
  return utilizador.id ?? null;
}

// PostgREST: rest('businesses?select=*&owner_id=eq.<uid>')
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
    if (r.status === 401 || r.status === 403) {
      throw new Error('Sessão expirada ou sem permissão. Entra outra vez.');
    }
    throw new Error(erro.message || `Erro ${r.status} ao falar com o servidor.`);
  }
  return r.status === 204 ? null : r.json();
}
