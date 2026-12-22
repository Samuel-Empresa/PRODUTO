'use client';
import { useEffect, useState } from 'react';
import { estatisticasBusca } from '../../lib/dados.js';

function Tabela({ titulo, linhas, colunaValor, valor }) {
  return (
    <div className="cartao">
      <h2>{titulo}</h2>
      {linhas.length === 0 && <p className="muted">Sem dados ainda.</p>}
      {linhas.length > 0 && (
        <table>
          <thead><tr><th>Consulta</th><th>{colunaValor}</th></tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.query}><td>{l.query}</td><td>{valor(l)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const dia = (iso) => (iso ? iso.slice(0, 10) : '—');

// Procura sem resposta → prioridades de captura (packages/procura).
// Só agregados: termo normalizado, categoria, bairro, contagens e
// sugestão de negócio a captar. Grupos raros ficam ocultos por
// privacidade (mínimo de buscas), para nunca expor quem procurou.
function PrioridadesCaptura({ procura }) {
  const { prioridades, porCategoria, porBairro, resumo } = procura;
  return (
    <div className="cartao">
      <h2>Prioridades de captura (procura sem resposta)</h2>
      <p className="muted">
        {resumo.consideradas} buscas sem/poucos resultados consideradas;{' '}
        {resumo.excluidasComResultados} já tinham resposta suficiente.{' '}
        {resumo.gruposOcultosPrivacidade} grupo(s) raro(s) oculto(s) por
        privacidade (mínimo {resumo.minimoContagem} buscas por grupo) —
        nunca se mostram consultas individuais. Liga ao guião de captura
        (docs/captura-negocios.md §6): captar primeiro onde a procura
        já existe e não encontra resposta.
      </p>
      {prioridades.length === 0 && (
        <p className="muted">Ainda sem procura agregada suficiente.
          Quando houver buscas reais sem resultado, as prioridades
          aparecem aqui.</p>
      )}
      {prioridades.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Procuram</th><th>Bairro</th><th>Buscas</th>
              <th>Sem resultado</th><th>Última</th><th>Pontos</th>
              <th>Captar primeiro</th>
            </tr>
          </thead>
          <tbody>
            {prioridades.map((p) => (
              <tr key={`${p.termo}|${p.bairro ?? ''}`}>
                <td><strong>{p.termo}</strong><br />
                  <span className="muted">{p.categoria}</span></td>
                <td>{p.bairro ?? 'não indicado'}</td>
                <td>{p.buscas}</td>
                <td>{p.semResultado}</td>
                <td>{dia(p.ultimaProcura)}</td>
                <td>{p.pontos}<br />
                  <span className="muted">{p.motivos.join('; ')}</span></td>
                <td>{p.sugestao}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {porCategoria.length > 0 && (
        <p className="muted">Por categoria:{' '}
          {porCategoria.map((c) => `${c.nome} (${c.buscas})`).join(' · ')}</p>
      )}
      {porBairro.length > 0 && (
        <p className="muted">Por bairro:{' '}
          {porBairro.map((b) => `${b.bairro} (${b.buscas})`).join(' · ')}</p>
      )}
    </div>
  );
}

export default function Estatisticas() {
  const [stats, setStats] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    estatisticasBusca().then(setStats).catch((e) => setErro(e.message));
  }, []);
  if (erro) return <p className="erro">{erro}</p>;
  if (!stats) return <p>A carregar…</p>;
  return (
    <>
      <h1>Estatísticas de busca</h1>
      <p className="muted">{stats.total} consultas registadas (search_history).
        Consultas sem resultado mostram procura que a plataforma ainda não
        satisfaz — boas candidatas a novos negócios/produtos.</p>
      <PrioridadesCaptura procura={stats.procura} />
      <Tabela titulo="Consultas mais frequentes" linhas={stats.frequentes}
        colunaValor="Vezes" valor={(l) => l.vezes} />
    </>
  );
}
