'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MODO_DEMO, entrar } from '../../lib/supabase.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const router = useRouter();

  if (MODO_DEMO) {
    return (
      <div className="cartao">
        <h1>Login</h1>
        <p>Estás em <strong>modo demo</strong> (sem variáveis Supabase): não é
        preciso login e os dados são fictícios. Para login real, define
        NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY em
        .env.local — o utilizador tem de estar em public.admins.</p>
      </div>
    );
  }

  async function submeter(e) {
    e.preventDefault();
    setErro('');
    try {
      await entrar(email, senha);
      router.replace('/');
    } catch (err) {
      setErro(err.message);
    }
  }

  return (
    <>
      <h1>Entrar (admin)</h1>
      <form onSubmit={submeter}>
        <label>Email <input type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha <input type="password" required value={senha}
          onChange={(e) => setSenha(e.target.value)} /></label>
        {erro && <p className="erro">{erro}</p>}
        <button type="submit">Entrar</button>
      </form>
    </>
  );
}
