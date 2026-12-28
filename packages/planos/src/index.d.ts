// Tipos de @produto/planos (a implementação é JS puro em index.js).
export interface Entitlements {
  maxProdutos: number | null; maxFotos: number | null;
  nivelDestaque: number; seloDestaque: boolean;
  iaPro: boolean; iaMensagensMes: number;
}
export interface Plano {
  id: string; nome: string; descricao: string;
  precoMensalKz: number | null; periodoDias: number | null;
  entitlements: Entitlements; precoDemo?: boolean;
}
export interface Subscricao {
  id?: string; business_id: string; plano_id: string; estado: string;
  metodo_pagamento?: string; periodo_inicio: string | null;
  periodo_fim: string | null; cancela_no_fim: boolean;
  negocio_nome?: string; is_exemplo?: boolean; created_at?: string;
}
export interface Pagamento {
  id?: string; subscription_id?: string; business_id: string;
  valor_kz: number; moeda: string; metodo: string; estado: string;
  referencia: string; expira_em?: string;
  confirmado_por?: string | null; confirmado_em?: string | null;
  negocio_nome?: string; is_exemplo?: boolean; created_at?: string;
}
export const PLANOS: Plano[];
export const PLANO_GRATIS: Plano;
export const ESTADOS_SUBSCRICAO: string[];
export const ESTADOS_PAGAMENTO: string[];
export const METODOS_PAGAMENTO: { id: string; nome: string; disponivelAgora: boolean; automatico: boolean; requer: string }[];
export const TIPOS_EVENTO_PROVEDOR: string[];
export const PAPEIS: string[];
export const PERMISSOES: Record<string, string[]>;
export const ROTULOS_PAPEL: Record<string, string>;
export function obterPlano(planoId: string, planos?: Plano[]): Plano;
export function obterMetodo(metodoId: string): unknown;
export function estadoEfetivo(s: Subscricao | null, agora?: Date | string): string | null;
export function temAcessoPago(s: Subscricao, agora?: Date | string): boolean;
export function entitlementsDe(s: Subscricao | null, agora?: Date | string, planos?: Plano[]): Entitlements;
export function podeAdicionar(e: Entitlements, campo: string, atual: number): boolean;
export function podeAdicionarProduto(e: Entitlements, atual: number): boolean;
export function podeAdicionarFoto(e: Entitlements, atual: number): boolean;
export function diasRestantes(s: Subscricao, agora?: Date | string): number | null;
export function aExpirarEm(s: Subscricao, dias?: number, agora?: Date | string): boolean;
export function gerarReferencia(agora?: Date | string, sufixo?: string): string;
export function criarSubscricaoPendente(opcoes: Record<string, unknown>): { ok: boolean; erro?: string; subscricao?: Subscricao; pagamento?: Pagamento };
export function confirmarPagamento(opcoes: Record<string, unknown>): { ok: boolean; erro?: string; jaConfirmado?: boolean; subscricao?: Subscricao; pagamento?: Pagamento };
export function recusarPagamento(opcoes: Record<string, unknown>): { ok: boolean; erro?: string; pagamento?: Pagamento };
export function cancelarSubscricao(s: Subscricao, opcoes?: { noFimDoPeriodo?: boolean }): { ok: boolean; erro?: string; subscricao?: Subscricao };
export function expirarSubscricao(s: Subscricao, agora?: Date | string): { ok: boolean; erro?: string; subscricao?: Subscricao };
export function aplicarEventoProvedor(opcoes: Record<string, unknown>): Record<string, unknown>;
export function instrucoesPagamentoManual(p: Pagamento, definicoes?: Record<string, string>): string;
export function formatarKz(valor: number): string;
export function resumoPlanos(s?: Subscricao[], p?: Pagamento[], agora?: Date | string): Record<string, unknown>;
export function dadosDemoPlanos(agora?: Date | string): { planos: Plano[]; subscricoes: Subscricao[]; pagamentos: Pagamento[] };
export function pode(papel: string, permissao: string): boolean;
