'use client';
// Secção "Como está o teu negócio" (US-012/US-013): quantas pessoas
// viram a página e quantas tocaram em "Conversar WhatsApp", nos
// últimos 7 e 30 dias. Linguagem simples, sem gráficos complicados.
// Só contagens: não sabemos quem são as pessoas (ver packages/metricas
// e supabase/migrations/0005_metricas_negocio.sql).
import { useEffect, useState } from 'react';
import { listarMetricasDoNegocio } from '../lib/dados.js';
import { MODO_DEMO } from '../lib/supabase.js';

function Linha({ rotulo, explicacao, contagem }) {
  return (
    <p style={{ margin: '0.4rem 0' }}>
      <strong>{rotulo}:</strong>{' '}
      {contagem.ultimos7Dias} nos últimos 7 dias ·{' '}
      {contagem.ultimos30Dias} nos últimos 30 dias
      <br />
      <span className="muted">{explicacao}</span>
    </p>
  );
}

export default function MetricasNegocio({ negocioId }) {
  const [metricas, setMetricas] = useState(undefined); // undefined=a carregar
  const [indisponivel, setIndisponivel] = useState(false);

  useEffect(() => {
    if (!negocioId) return;
    let vivo = true;
    listarMetricasDoNegocio(negocioId)
      .then((m) => { if (vivo) setMetricas(m); })
      .catch(() => { if (vivo) setIndisponivel(true); });
    return () => { vivo = false; };
  }, [negocioId]);

  return (
    <div className="cartao">
      <h2 style={{ marginTop: 0 }}>Como está o teu negócio</h2>
      {MODO_DEMO && (
        <p className="muted">
          Números fictícios de demonstração — com o teu negócio real,
          aqui aparecem as contagens verdadeiras.
        </p>
      )}
      {metricas === undefined && !indisponivel && (
        <p className="muted">A carregar os números…</p>
      )}
      {indisponivel && (
        <p className="muted">
          Os números ainda não estão disponíveis. Volta a tentar mais tarde.
        </p>
      )}
      {metricas && (
        <>
          <Linha
            rotulo="Contactos WhatsApp"
            explicacao="Pessoas que tocaram em “Conversar WhatsApp” para falar contigo."
            contagem={metricas.whatsapp}
          />
          <Linha
            rotulo="Visualizações"
            explicacao="Pessoas que abriram a página do teu negócio."
            contagem={metricas.visualizacao}
          />
          <p className="muted" style={{ marginBottom: 0 }}>
            São só contagens de números: não sabemos quem são as pessoas.
          </p>
        </>
      )}
    </div>
  );
}
