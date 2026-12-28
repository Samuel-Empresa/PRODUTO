// Tipos de @produto/emails (a implementação é JS puro em index.js).
export interface MensagemOutbox {
  id?: string; tipo: string; destinatario: string;
  business_id: string | null; assunto: string;
  corpo_texto: string; corpo_html: string; estado: string;
  tentativas: number; proxima_tentativa_em: string;
  enviado_em: string | null; ultimo_erro: string | null;
  chave_idempotencia: string; created_at: string; is_exemplo?: boolean;
}
export interface ProvedorEmail {
  nome: string;
  enviar(m: { para: string; assunto: string; texto: string; html: string }): Promise<{ idExterno?: string }>;
}
export const TIPOS_EMAIL: string[];
export const ROTULOS_EMAIL: Record<string, string>;
export function renderizarEmail(tipo: string, dados?: Record<string, unknown>, opcoes?: { nomePlataforma?: string }): { ok: boolean; erro?: string; tipo?: string; assunto?: string; texto?: string; html?: string };
export function criarMensagemOutbox(opcoes: Record<string, unknown>): { ok: boolean; erro?: string; mensagem?: MensagemOutbox };
export function processarOutbox(mensagens: MensagemOutbox[], provedor: ProvedorEmail, opcoes?: Record<string, unknown>): Promise<{ ok: boolean; erro?: string; mensagens: MensagemOutbox[]; resumo: Record<string, number> | null }>;
export function minutosBackoff(tentativas: number): number;
export function criarProvedorLog(opcoes?: { registar?: (linha: string) => void }): ProvedorEmail & { enviados: unknown[] };
export function criarProvedorNaoConfigurado(nome?: string): ProvedorEmail;
export function emailValido(email: string): boolean;
export function formatarKz(valor: number): string;
export function formatarDataLuanda(valor: Date | string): string;
export function dadosDemoEmails(agora?: Date | string): MensagemOutbox[];
