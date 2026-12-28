import { getPayload } from 'payload'
import React from 'react'

import config from '@/payload.config'

export const dynamic = 'force-dynamic'

/**
 * Página simples deste serviço: mostra as Definições editadas no painel
 * (prova de que trocar texto no painel reflete sem código) e liga ao /admin.
 * O site público continua a ser o Astro (apps/web).
 */
export default async function HomePage() {
  let nome = 'Plataforma'
  let titulo = 'O que procuras hoje?'
  let descricao = ''
  let manutencao = false
  let mensagemManutencao = ''
  try {
    const payload = await getPayload({ config: await config })
    const defs = (await payload.findGlobal({ slug: 'definicoes' })) as unknown as Record<string, unknown>
    nome = (defs.nomePlataforma as string) || nome
    titulo = (defs.textoInicialTitulo as string) || titulo
    descricao = (defs.textoInicialDescricao as string) || ''
    manutencao = Boolean(defs.manutencao)
    mensagemManutencao = (defs.mensagemManutencao as string) || ''
  } catch {
    // Sem base de dados ainda (primeiro arranque): mostra textos por defeito.
  }

  return (
    <div className="home">
      <div className="content">
        <h1>{nome}</h1>
        {manutencao ? (
          <p>{mensagemManutencao || 'Estamos em manutenção. Volta daqui a pouco.'}</p>
        ) : (
          <>
            <h2>{titulo}</h2>
            <p>{descricao}</p>
          </>
        )}
        <div className="links">
          <a className="admin" href="/admin">
            Entrar no painel
          </a>
        </div>
        <p style={{ opacity: 0.7, maxWidth: 520 }}>
          Aqui o administrador e os donos de negócio gerem negócios, produtos, fotos, preços,
          categorias, planos e definições — sem código. O site dos clientes é a app web (Astro).
        </p>
      </div>
    </div>
  )
}
