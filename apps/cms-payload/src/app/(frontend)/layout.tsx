import React from 'react'
import './styles.css'

export const metadata = {
  description: 'Painel de conteúdo da plataforma de catálogo de Luanda.',
  title: 'Painel da Plataforma',
}

export default function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props
  return (
    <html lang="pt">
      <body>
        <main>{children}</main>
      </body>
    </html>
  )
}
