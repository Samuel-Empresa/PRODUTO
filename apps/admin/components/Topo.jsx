'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { MODO_DEMO, sessaoAtual, sair } from '../lib/supabase.js';

export default function Topo() {
  const [sessao, setSessao] = useState(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const s = sessaoAtual();
    setSessao(s);
    // Fora do modo demo, sem login não há admin (RLS também bloqueia).
    if (!MODO_DEMO && !s && pathname !== '/login') router.replace('/login');
  }, [pathname, router]);

  return (
    <>
      <header className="topo">
        <strong>PRODUTO — Admin</strong>
        <nav>
          <Link href="/">Resumo</Link>
          <Link href="/moderacao">Moderação</Link>
          <Link href="/negocios">Negócios</Link>
          <Link href="/produtos">Produtos</Link>
          <Link href="/categorias">Categorias</Link>
          <Link href="/estatisticas">Estatísticas</Link>
          <Link href="/planos">Planos e pagamentos</Link>
        </nav>
        <span style={{ marginLeft: 'auto' }} className="muted">
          {MODO_DEMO ? 'modo demo' : sessao?.email}
          {!MODO_DEMO && sessao && (
            <button className="secundario" style={{ marginLeft: '0.6rem' }}
              onClick={() => { sair(); router.replace('/login'); }}>Sair</button>
          )}
        </span>
      </header>
      {MODO_DEMO && (
        <div className="demo">
          MODO DEMO — dados fictícios (is_exemplo), guardados só neste browser.
          Define NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY para ligar ao Supabase.
        </div>
      )}
    </>
  );
}
