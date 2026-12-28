// Telefone alternativo do negócio (businesses.telefone), preenchido
// pelo dono na área dele. Antes caía fora do mapeamento público:
// quem não usa WhatsApp não tinha como ligar.
//
// A validação na área do dono ainda aceita texto livre, por isso aqui
// só se mostra um número angolano reconhecível — telemóvel (9xx) ou
// fixo (2xx), 9 dígitos, com ou sem indicativo +244. Texto que não
// seja um número válido não vira link nem aparece: não se inventa
// contacto a partir de lixo gravado.

export interface Telefone {
  /** formato internacional, ex.: +244923456789 */
  e164: string;
  /** formato legível, ex.: +244 923 456 789 */
  exibicao: string;
  /** link de chamada, ex.: tel:+244923456789 */
  link: string;
}

export function normalizarTelefone(valor: unknown): Telefone | null {
  if (typeof valor !== 'string') return null;
  let d = valor.replace(/[\s()-]/g, '');
  if (d.startsWith('+244')) d = d.slice(4);
  else if (d.startsWith('00244')) d = d.slice(5);
  else if (d.startsWith('244') && d.length === 12) d = d.slice(3);
  if (!/^(9[1-9]\d{7}|2\d{8})$/.test(d)) return null;
  return {
    e164: `+244${d}`,
    exibicao: `+244 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`,
    link: `tel:+244${d}`,
  };
}

/**
 * Telefone de voz a mostrar na página pública. Se for o mesmo número
 * do WhatsApp, não se duplica: o botão de WhatsApp já o cobre.
 */
export function telefoneDoNegocio(negocio: {
  telefone?: string;
  whatsapp?: string;
}): Telefone | null {
  const tel = normalizarTelefone(negocio.telefone);
  if (!tel) return null;
  const wa = normalizarTelefone(negocio.whatsapp);
  if (wa && wa.e164 === tel.e164) return null;
  return tel;
}
