'use client';
// Ação "Pedir alteração": o gerente não edita nada — pede à equipa por
// WhatsApp. O número de apoio vem de NEXT_PUBLIC_WHATSAPP_APOIO (configurado
// pela equipa no deploy). Sem número, mostra placeholder claro e NÃO
// inventa contacto nenhum.
import { linkPedirAlteracao } from '@produto/dono';

export default function PedirAlteracao({ negocioNome, assunto, rotulo = 'Pedir alteração' }) {
  const link = linkPedirAlteracao({
    numeroApoio: process.env.NEXT_PUBLIC_WHATSAPP_APOIO,
    negocioNome,
    assunto,
  });
  if (!link) {
    return (
      <span>
        <button disabled title="Número de apoio ainda não configurado">{rotulo}</button>
        <span className="muted" style={{ marginLeft: '0.5rem' }}>
          (número de apoio da equipa ainda por configurar)
        </span>
      </span>
    );
  }
  return (
    <a href={link} target="_blank" rel="noreferrer">
      <button>{rotulo}</button>
    </a>
  );
}
