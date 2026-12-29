import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { pt } from '@payloadcms/translations/languages/pt'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { AiProviders } from './collections/AiProviders'
import { Businesses } from './collections/Businesses'
import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Plans } from './collections/Plans'
import { Products } from './collections/Products'
import { Users } from './collections/Users'
import { SiteSettings } from './globals/SiteSettings'
import { supabaseStorageAdapter } from './lib/storage-supabase'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const databaseUrl = process.env.DATABASE_URL || 'file:./cms-local.db'
const ehPostgres = databaseUrl.startsWith('postgres')

// Endereço público do painel. No Render, RENDER_EXTERNAL_URL é dado pela
// plataforma; NEXT_PUBLIC_SERVER_URL manda quando há domínio próprio.
const serverUrl = process.env.NEXT_PUBLIC_SERVER_URL || process.env.RENDER_EXTERNAL_URL || undefined

// O pooler do Supabase exige TLS. A connection string copiada do painel nem
// sempre traz sslmode, por isso força-se aqui só para hosts do Supabase
// (a menos que a string peça explicitamente sslmode=disable).
const precisaSslSupabase =
  ehPostgres && /supabase\.(co|com)/.test(databaseUrl) && !databaseUrl.includes('sslmode=disable')

/**
 * Painel de conteúdo da plataforma (Payload CMS 3 dentro do Next.js).
 *
 * - Local/prova: SQLite num ficheiro (DATABASE_URL=file:./cms-local.db).
 * - Produção: Postgres do Supabase com schema separado `payload`
 *   (DATABASE_URL=postgres://…), para não misturar com as tabelas públicas.
 * - Fotos: disco local na prova; Supabase Storage (bucket produto-fotos,
 *   leitura pública, escrita só servidor) quando SUPABASE_URL +
 *   SUPABASE_SERVICE_ROLE_KEY estão definidos. Sem R2/cartão.
 */
export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: {
      titleSuffix: '— Painel da Plataforma',
      description: 'Gere negócios, produtos, fotos, preços, categorias, planos e definições sem código.',
    },
    components: {
      beforeDashboard: ['@/components/AntesDoPainel'],
      graphics: { Logo: '@/components/LogoPainel', Icon: '@/components/LogoPainel' },
    },
  },
  i18n: {
    fallbackLanguage: 'pt',
    supportedLanguages: { pt },
  },
  collections: [Businesses, Products, Media, Categories, Plans, AiProviders, Pages, Users],
  globals: [SiteSettings],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  serverURL: serverUrl,
  cors: serverUrl ? [serverUrl] : undefined,
  csrf: serverUrl ? [serverUrl] : undefined,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: ehPostgres
    ? postgresAdapter({
        pool: {
          connectionString: databaseUrl,
          // Instância pequena (Render free) + session pooler do Supabase:
          // poucas ligações, libertadas depressa.
          max: 5,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
          ...(precisaSslSupabase ? { ssl: { rejectUnauthorized: false } } : {}),
        },
        schemaName: process.env.PAYLOAD_DB_SCHEMA || 'payload',
        // Nunca sincronizar o schema "a olho" (push) contra Postgres:
        // produção só muda por migrações versionadas em src/migrations,
        // geradas com `npm run payload -- migrate:create <nome>` e revistas.
        push: false,
      })
    : sqliteAdapter({ client: { url: databaseUrl } }),
  sharp,
  plugins: (() => {
    const adapterFotos = supabaseStorageAdapter()
    return adapterFotos
      ? [
          cloudStoragePlugin({
            collections: {
              media: {
                adapter: adapterFotos,
                // URL pública direta do Supabase Storage: o catálogo
                // público lê a foto sem passar pelo painel (Render a dormir
                // não parte as fotos). Escrita continua só no servidor.
                disablePayloadAccessControl: true,
              },
            },
          }),
        ]
      : []
  })(),
})
