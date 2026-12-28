'use client';
// Área do gerente — SÓ VISUALIZAÇÃO (Samuel, 2026-12-28). O gerente vê os
// seus negócios e o estado; quem gere é a equipa interna no Payload.
// Alterações pedem-se com "Pedir alteração" (WhatsApp da equipa).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { listarMeusNegocios, listarCategorias } from '../lib/dados.js';
import { estadoParaDono } from '@produto/dono';
import PedirAlteracao from '../components/PedirAlteracao.jsx';

export default function MeusNegocios() {
  const [negocios, setNegocios] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    Promise.all([listarMeusNegocios(), listarCategorias()])
      .then(([ns, cs]) => { setNegocios(ns); setCategorias(cs); })
      .catch((e) => setErro(e.message));
  }, []);

  const nomeCategoria = (id) => categorias.find((c) => c.id === id)?.name ?? '—';

  return (
    <>
      <h1>O meu negócio</h1>
      <p className="muted">
        Aqui só visualizas. Quem gere os dados é a equipa da plataforma —
        se precisares de mudar alguma coisa, usa “Pedir alteração”.
      </p>
      {erro && <p className="erro">{erro}</p>}
      {negocios === null && !erro && <p className="muted">A carregar…</p>}
      {negocios?.length === 0 && (
        <div className="cartao">
          <p>Ainda não tens nenhum negócio ligado a esta conta.
          Fala com a equipa para ligarem o teu negócio.</p>
          <PedirAlteracao assunto="ligar o meu negócio à minha conta" />
        </div>
      )}
      {negocios?.map((n) => {
        const estado = estadoParaDono(n.status);
        return (
          <div className="cartao" key={n.id}>
            <h2 style={{ marginTop: 0 }}>
              <Link href={`/negocios/${n.id}`}>{n.name}</Link>
              {n.is_exemplo ? ' (fictício)' : ''}
            </h2>
            <p className="muted" style={{ margin: '0.2rem 0' }}>
              {nomeCategoria(n.category_id)} · {n.bairro ?? '—'}, Luanda · {n.whatsapp ?? 'sem WhatsApp'}
            </p>
            <p style={{ margin: '0.2rem 0' }}>
              <span className={`estado estado-${n.status}`}>{estado.rotulo}</span>
              {' — '}{estado.explicacao}
            </p>
            {n.status === 'recusado' && n.motivo_recusa && (
              <p className="erro">Motivo: {n.motivo_recusa}</p>
            )}
            <div className="acoes" style={{ marginTop: '0.6rem' }}>
              <Link href={`/negocios/${n.id}`}><button>Ver negócio e produtos</button></Link>
              <PedirAlteracao negocioNome={n.name} />
            </div>
          </div>
        );
      })}
    </>
  );
}
