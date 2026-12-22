'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { listarNegocios, listarProdutos, estatisticasBusca } from '../lib/dados.js';

export default function Resumo() {
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    Promise.all([listarNegocios(), listarProdutos(), estatisticasBusca()])
      .then(([negocios, produtos, buscas]) => setResumo({
        pendentes: negocios.filter((n) => n.status === 'pendente').length,
        ativos: negocios.filter((n) => n.status === 'ativo').length,
        negocios: negocios.length,
        produtos: produtos.length,
        buscas: buscas.total,
        semResultado: buscas.semResultado.length,
      }))
      .catch((e) => setErro(e.message));
  }, []);
  if (erro) return <p className="erro">{erro}</p>;
  if (!resumo) return <p>A carregar…</p>;
  const cartoes = [
    ['Registos pendentes', resumo.pendentes, '/moderacao'],
    ['Negócios ativos', resumo.ativos, '/negocios'],
    ['Negócios no total', resumo.negocios, '/negocios'],
    ['Produtos/serviços', resumo.produtos, '/produtos'],
    ['Buscas registadas', resumo.buscas, '/estatisticas'],
    ['Consultas sem resultado', resumo.semResultado, '/estatisticas'],
  ];
  return (
    <>
      <h1>Resumo</h1>
      <div className="grelha">
        {cartoes.map(([titulo, valor, href]) => (
          <Link key={titulo} href={href} className="cartao" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="numero">{valor}</div>
            <div>{titulo}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
