import type { Access, FieldAccess } from 'payload'

/**
 * Regras de acesso do painel, em linguagem simples:
 * - admin: vê e mexe em tudo;
 * - dono: só vê/mexe no que é dele (campo `dono`);
 * - público (sem login): só lê o que está publicado e aprovado.
 *
 * Estas funções correm no servidor em TODOS os pedidos REST/GraphQL e no
 * painel. A Local API só as respeita com `overrideAccess: false`.
 */

type Utilizador = { id: string | number; role?: string } | null | undefined

export const ehAdmin = (user: Utilizador): boolean => user?.role === 'admin'
export const ehDono = (user: Utilizador): boolean => user?.role === 'dono'

/** Só admin. */
export const soAdmin: Access = ({ req: { user } }) => ehAdmin(user as Utilizador)

/** Admin ou qualquer utilizador com login. */
export const comLogin: Access = ({ req: { user } }) => Boolean(user)

/**
 * Leitura de catálogo (negócios/produtos):
 * admin vê tudo; dono vê os seus (incl. rascunhos) + os publicados dos outros;
 * público só os publicados. `extraPublico` aperta a regra pública
 * (ex.: negócio aprovado, produto não oculto).
 */
export const leituraCatalogo =
  (extraPublico: Record<string, unknown> = {}): Access =>
  ({ req: { user } }) => {
    const u = user as Utilizador
    if (ehAdmin(u)) return true
    const publicado = { and: [{ _status: { equals: 'published' } }, extraPublico] }
    if (u) return { or: [{ dono: { equals: u.id } }, publicado] } as never
    return publicado as never
  }

/** Escrita só no que é do dono; admin em tudo. */
export const escritaDoDono: Access = ({ req: { user } }) => {
  const u = user as Utilizador
  if (ehAdmin(u)) return true
  if (u) return { dono: { equals: u.id } } as never
  return false
}

/** Leitura pública só de registos ativos; com login vê tudo (categorias/planos). */
export const leituraAtivos: Access = ({ req: { user } }) =>
  user ? true : ({ ativo: { equals: true } } as never)

/** Campo que só o admin pode ver/mudar (moderação, destaque, IDs internos). */
export const campoSoAdmin: FieldAccess = ({ req: { user } }) => ehAdmin(user as Utilizador)

/** Quem pode entrar no painel: admin e dono (ambos gerem sem código). */
export const podeEntrarNoPainel = ({ req: { user } }: { req: { user?: unknown } }): boolean =>
  Boolean(user)
