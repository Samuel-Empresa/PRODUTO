'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MODO_DEMO, entrar, criarConta } from '../../lib/supabase.js';

export default function Login() {
  const [modo, setModo] = useState('entrar'); // entrar | criar
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const router = useRouter();

  if (MODO_DEMO) {
    return (
      <div className="cartao">
        <h1>Entrar</h1>
        <p>Estás em <strong>modo demo</strong> (sem variáveis Supabase): não é
        preciso login e os dados são fictícios. Para login real, define
        NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY em
        .env.local. Cada dono só vê os negócios da sua conta.</p>
      </div>
    );
  }

  async function submeter(e) {
    e.preventDefault();
    setErro(''); setMensagem('');
    if (senha.length < 6) { setErro('A senha deve ter pelo menos 6 caracteres.'); return; }
    try {
      if (modo === 'entrar') {
        await entrar(email, senha);
        router.replace('/');
      } else {
        const r = await criarConta(email, senha);
        if (r.precisaConfirmarEmail) {
          setMensagem('Conta criada. Confirma o email que te enviámos e depois entra.');
          setModo('entrar');
        } else {
          router.replace('/');
        }
      }
    } catch (err) {
      setErro(err.message);
    }
  }

  return (
    <>
      <h1>{modo === 'entrar' ? 'Entrar na área do gerente' : 'Criar conta de gerente'}</h1>
      <form onSubmit={submeter}>
        <label>Email <input type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha <input type="password" required value={senha}
          onChange={(e) => setSenha(e.target.value)} /></label>
        {erro && <p className="erro">{erro}</p>}
        {mensagem && <p className="sucesso">{mensagem}</p>}
        <button type="submit">{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        <button type="button" className="secundario"
          onClick={() => { setModo(modo === 'entrar' ? 'criar' : 'entrar'); setErro(''); }}>
          {modo === 'entrar' ? 'Ainda não tenho conta' : 'Já tenho conta'}
        </button>
      </form>
    </>
  );
}
