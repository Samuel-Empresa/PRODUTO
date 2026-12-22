'use client';
import { useEffect, useState } from 'react';
import { listarNegocios, moderarNegocio } from '../../lib/dados.js';

export default function Moderacao() {
  const [negocios, setNegocios] = useState([]);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregar = () => listarNegocios()
    .then((ns) => setNegocios(ns.filter((n) => n.status === 'pendente')))
    .catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  async function agir(negocio, acao) {
    setErro(''); setMensagem('');
    const motivo = acao === 'recusar'
      ? window.prompt('Motivo da recusa (opcional):') ?? undefined
      : undefined;
    try {
      await moderarNegocio(negocio, acao, motivo);
      setMensagem(`"${negocio.name}" ${acao === 'aprovar' ? 'aprovado e visível nas procuras' : 'recusado'}.`);
      carregar();
    } catch (e) { setErro(e.message); }
  }

  return (
    <>
      <h1>Moderação — registos pendentes</h1>
      <p className="muted">Registos pendentes não aparecem publicamente.
        Aprovar torna o negócio visível; recusar guarda o motivo.</p>
      {erro && <p className="erro">{erro}</p>}
      {mensagem && <p className="sucesso">{mensagem}</p>}
      {negocios.length === 0 && <p>Sem registos pendentes. 🎉</p>}
      {negocios.map((n) => (
        <div className="cartao" key={n.id}>
          <strong>{n.name}</strong>{n.is_exemplo ? ' (fictício)' : ''}<br />
          <span className="muted">
            {n.bairro}, {n.cidade} · WhatsApp {n.whatsapp ?? '—'} ·
            registado {n.created_at ? new Date(n.created_at).toLocaleString('pt-AO') : '—'}
          </span>
          {n.description && <p>{n.description}</p>}
          <div className="acoes">
            <button onClick={() => agir(n, 'aprovar')}>Aprovar</button>
            <button className="perigo" onClick={() => agir(n, 'recusar')}>Recusar</button>
          </div>
        </div>
      ))}
    </>
  );
}
