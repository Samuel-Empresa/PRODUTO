import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { pt } from '@payloadcms/translations/languages/pt'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Businesses } from './collections/Businesses'
import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Plans } from './collections/Plans'
import { Products } from './collections/Products'
import { Users } from './collections/Users'
import { SiteSettings } from './globals/SiteSettings'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const databaseUrl = process.env.DATABASE_URL || 'file:./cms-local.db'
const ehPostgres = databaseUrl.startsWith('postgres')

/**
 * Painel de conteúdo da plataforma (Payload CMS 3 dentro do Next.js).
 *
 * - Local/prova: SQLite num ficheiro (DATABASE_URL=file:./cms-local.db).
 * - Produção: Postgres do Supabase com schema separado `payload`
 *   (DATABASE_URL=postgres://…), para não misturar com as tabelas públicas.
 * - Fotos: disco local na prova; S3-compatível (Supabase Storage/R2) quando
 *   S3_BUCKET está definido.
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
  collections: [Businesses, Products, Media, Categories, Plans, Pages, Users],
  globals: [SiteSettings],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: ehPostgres
    ? postgresAdapter({
        pool: { connectionString: databaseUrl },
        schemaName: process.env.PAYLOAD_DB_SCHEMA || 'payload',
      })
    : sqliteAdapter({ client: { url: databaseUrl } }),
  sharp,
  plugins: process.env.S3_BUCKET
    ? [
        s3Storage({
          collections: { media: true },
          bucket: process.env.S3_BUCKET,
          config: {
            endpoint: process.env.S3_ENDPOINT || undefined,
            region: process.env.S3_REGION || 'auto',
            credentials: {
              accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
            },
            forcePathStyle: true,
          },
        }),
      ]
    : [],
})
