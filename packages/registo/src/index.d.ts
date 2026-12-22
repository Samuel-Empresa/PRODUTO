export const CATEGORIAS: { slug: string; nome: string }[];
export const MUNICIPIOS_LUANDA: string[];
export const ESTADOS: string[];
export function transicaoEstado(atual: string, acao: string):
  { ok: boolean; estado?: string; erro?: string };
export function validarNif(valor?: string | null):
  { ok: boolean; vazio?: boolean; normalizado?: string | null; tipo?: string; erro?: string };
export function mascaraNif(nif?: string | null): string | null;
export function normalizarWhatsapp(valor?: string | null):
  { ok: boolean; normalizado?: string; exibicao?: string; link?: string; erro?: string };
export function validarPrecoKz(valor?: string | number | null):
  { ok: boolean; normalizado?: number; erro?: string };
export function formatarPrecoKz(n: number): string;
export function validarHorario(valor?: string | null):
  { ok: boolean; vazio?: boolean; normalizado?: Record<string, { abre: string; fecha: string }>; erro?: string };
export function validarMunicipio(valor?: string | null):
  { ok: boolean; normalizado?: string; erro?: string };
export function validarBairro(valor?: string | null):
  { ok: boolean; normalizado?: string; erro?: string };
export function gerarSlug(nome: string): string;
export function validarRegisto(entrada?: Record<string, unknown>):
  { ok: boolean; erros: Record<string, string>; dados: Record<string, any> };
export function validarProduto(entrada?: Record<string, unknown>):
  { ok: boolean; erros: Record<string, string>; dados: Record<string, any> };
