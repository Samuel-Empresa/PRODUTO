import React from 'react'

import { lerSaudeGestor } from '../lib/sync-provedores'

/**
 * Atalhos em português no topo do painel: a equipa interna chega a tudo com um
 * clique, sem saber nomes técnicos. (Componente de servidor do Payload.)
 */
const ATALHOS: Array<{ titulo: string; descricao: string; href: string }> = [
  { titulo: 'Negócios', descricao: 'Lojas, fotos de capa, WhatsApp, bairro', href: '/admin/collections/businesses' },
  { titulo: 'Produtos e preços', descricao: 'Preço em KZ, foto, stock, disponibilidade', href: '/admin/collections/products' },
  { titulo: 'Fotos', descricao: 'Enviar e organizar fotografias', href: '/admin/collections/media' },
  { titulo: 'Categorias', descricao: 'Tipos de negócio e produto', href: '/admin/collections/categories' },
  { titulo: 'Planos', descricao: 'Grátis, destaque, limites e preços', href: '/admin/collections/plans' },
  { titulo: 'Provedores de IA', descricao: 'Ordem, modelos, quotas e saúde dos fornecedores de IA', href: '/admin/collections/ai-providers' },
  { titulo: 'Utilizadores', descricao: 'Equipa interna e gerentes (só visualizam)', href: '/admin/collections/users' },
  { titulo: 'Páginas de conteúdo', descricao: 'Termos, ajuda, textos do site', href: '/admin/collections/pages' },
  { titulo: 'Definições da plataforma', descricao: 'Nome, textos iniciais, contactos, manutenção', href: '/admin/globals/definicoes' },
]

export default async function AntesDoPainel() {
  const saude = await lerSaudeGestor()
  return (
    <div style={{ marginBottom: '1.5rem' }}>
      <h2 style={{ margin: '0 0 0.25rem' }}>Painel da plataforma</h2>
      <p style={{ margin: '0 0 1rem', opacity: 0.75 }}>
        Gere tudo aqui, sem código: escolhe uma área, edita e publica. Rascunho ainda não está no
        site; só o publicado (e aprovado) aparece para os clientes.
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
          gap: '0.75rem',
        }}
      >
        {ATALHOS.map((a) => (
          <a
            key={a.href}
            href={a.href}
            style={{
              border: '1px solid var(--theme-elevation-150)',
              borderRadius: 8,
              padding: '0.9rem 1rem',
              textDecoration: 'none',
              color: 'inherit',
              background: 'var(--theme-elevation-50)',
            }}
          >
            <strong style={{ display: 'block', marginBottom: '0.25rem' }}>{a.titulo}</strong>
            <span style={{ fontSize: '0.85rem', opacity: 0.75 }}>{a.descricao}</span>
          </a>
        ))}
      </div>
      <h3 style={{ margin: '1.5rem 0 0.5rem' }}>Saúde dos provedores de IA (hoje)</h3>
      {!saude.disponivel ? (
        <p style={{ margin: 0, opacity: 0.75 }}>
          Sem dados ainda. {saude.motivo} A rota continua a funcionar com a ordem por defeito
          (Groq → Kafox → OpenRouter, corrida com atraso de 3 s).
        </p>
      ) : saude.linhas.length === 0 ? (
        <p style={{ margin: 0, opacity: 0.75 }}>Registo vazio no Supabase — sem provedores para mostrar.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.9rem' }}>
            <thead>
              <tr>
                {['Provedor', 'Função', 'Pedidos hoje', 'Sucessos', 'Falhas', 'Latência média', 'Quota restante'].map(
                  (cabecalho) => (
                    <th
                      key={cabecalho}
                      style={{ textAlign: 'left', padding: '0.4rem 0.6rem', borderBottom: '1px solid var(--theme-elevation-150)' }}
                    >
                      {cabecalho}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {saude.linhas.map((linha) => (
                <tr key={`${linha.slug}-${linha.funcao}`} style={{ opacity: linha.ativo ? 1 : 0.55 }}>
                  <td style={{ padding: '0.4rem 0.6rem' }}>
                    {linha.nome}
                    {linha.ativo ? '' : ' (inativo)'}
                  </td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>{linha.funcao}</td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>{linha.pedidosHoje}</td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>{linha.sucessos}</td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>{linha.falhas}</td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>
                    {linha.latenciaMediaMs == null ? '—' : `${linha.latenciaMediaMs} ms`}
                  </td>
                  <td style={{ padding: '0.4rem 0.6rem' }}>
                    {linha.quotaRestante == null ? 'desconhecida' : `${linha.quotaRestante} de ${linha.quotaDiaria}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
