'use client';
// Vista do gerente de um negócio — SÓ VISUALIZAÇÃO (Samuel, 2026-12-28):
// dados, produtos/preços, estado e métricas. Sem editar/criar/apagar;
// alterações via "Pedir alteração" (WhatsApp da equipa).
// Com export estático só existe o HTML placeholder; o id real lê-se do URL.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  obterMeuNegocio, listarProdutosDoNegocio, listarCategorias,
} from '../../../lib/dados.js';
import {
  estadoParaDono, disponibilidadeProduto, horarioParaTexto,
} from '@produto/dono';
import { formatarPrecoKz } from '@produto/registo';
import MetricasNegocio from '../../../components/MetricasNegocio.jsx';
import PedirAlteracao from '../../../components/PedirAlteracao.jsx';

export default function VerNegocio() {
  const [id, setId] = useState(null);
  useEffect(() => {
    const m = window.location.pathname.match(/\/negocios\/([^/]+)/);
    setId(m ? decodeURIComponent(m[1]) : null);
  }, []);
  const [negocio, setNegocio] = useState(undefined);
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!id) return;
    Promise.all([obterMeuNegocio(id), listarProdutosDoNegocio(id), listarCategorias()])
      .then(([n, ps, cs]) => { setNegocio(n); setProdutos(ps); setCategorias(cs); })
      .catch((e) => setErro(e.message));
  }, [id]);

  if (erro) return <p className="erro">{erro}</p>;
  if (negocio === undefined) return <p className="muted">A carregar…</p>;
  if (negocio === null) {
    return (
      <div className="cartao">
        <h1>Negócio não encontrado</h1>
        <p>Este negócio não existe ou não pertence à tua conta.</p>
        <Link href="/">← O meu negócio</Link>
      </div>
    );
  }

  const estado = estadoParaDono(negocio.status);
  const nomeCategoria = (cid) => categorias.find((c) => c.id === cid)?.name ?? '—';
  const horario = horarioParaTexto(negocio.horario);
  const linha = (rotulo, valor) => valor ? (
    <p style={{ margin: '0.2rem 0' }}><strong>{rotulo}:</strong> {valor}</p>
  ) : null;

  return (
    <>
      <p><Link href="/">← O meu negócio</Link></p>
      <h1>{negocio.name}{negocio.is_exemplo ? ' (fictício)' : ''}</h1>
      <p>
        <span className={`estado estado-${negocio.status}`}>{estado.rotulo}</span>
        {' — '}{estado.explicacao}
      </p>
      {negocio.status === 'recusado' && negocio.motivo_recusa && (
        <p className="erro">Motivo da recusa: {negocio.motivo_recusa}</p>
      )}
      <div className="acoes">
        <PedirAlteracao negocioNome={negocio.name} />
      </div>

      <MetricasNegocio negocioId={id} />

      <div className="cartao">
        <h2>Dados do negócio</h2>
        {linha('Categoria', nomeCategoria(negocio.category_id))}
        {linha('Bairro', negocio.bairro)}
        {linha('Município', negocio.municipio)}
        {linha('Endereço', negocio.endereco)}
        {linha('WhatsApp', negocio.whatsapp)}
        {linha('Telefone', negocio.telefone)}
        {linha('Horário', horario)}
        {linha('Descrição', negocio.description)}
        {linha('Entrega', negocio.condicoes_entrega)}
        {linha('Garantia', negocio.condicoes_garantia)}
        {linha('Promoção', negocio.promocao)}
        <p className="muted">
          Algo errado ou desatualizado? Usa “Pedir alteração” — a equipa
          atualiza por ti.
        </p>
      </div>

      <div className="cartao" style={{ overflowX: 'auto' }}>
        <h2>Produtos e serviços ({produtos.length})</h2>
        {produtos.length === 0 && (
          <p className="muted">Ainda sem produtos. Pede à equipa para adicionar.</p>
        )}
        {produtos.length > 0 && (
          <table>
            <thead><tr>
              <th>Nome</th><th>Categoria</th><th>Tipo</th><th>Preço</th>
              <th>Stock</th><th>Disponibilidade</th><th></th>
            </tr></thead>
            <tbody>
              {produtos.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}{p.is_exemplo ? ' (fictício)' : ''}
                    {p.description && <div className="muted">{p.description}</div>}</td>
                  <td>{nomeCategoria(p.category_id)}</td>
                  <td>{p.tipo === 'servico' ? 'Serviço' : 'Produto'}</td>
                  <td>{p.price_kz != null ? formatarPrecoKz(p.price_kz) : '—'}</td>
                  <td>{p.stock ?? '—'}{p.unidade ? ` ${p.unidade}` : ''}</td>
                  <td>{disponibilidadeProduto(p).rotulo}</td>
                  <td>
                    <PedirAlteracao
                      negocioNome={negocio.name}
                      assunto={`alterar "${p.name}" (preço/stock/dados)`}
                      rotulo="Pedir alteração"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
