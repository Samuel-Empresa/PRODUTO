/**
 * Verificação de saúde para o Render (healthCheckPath: /saude).
 * Barata e sem segredos: confirma que o processo responde e indica apenas
 * SE as peças de produção estão configuradas (nunca os valores).
 * Não toca na base de dados — as migrações correm antes do arranque e uma
 * falha de BD aparece nos logs/primeiro acesso ao /admin.
 */
export const dynamic = 'force-dynamic'

export function GET() {
  const databaseUrl = process.env.DATABASE_URL || ''
  return Response.json(
    {
      ok: true,
      servico: 'painel-payload',
      baseDeDados: databaseUrl.startsWith('postgres') ? 'postgres' : 'sqlite-local',
      fotosExternas: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      fotosOnde: process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? 'supabase-storage' : 'disco-local',
      syncSupabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
