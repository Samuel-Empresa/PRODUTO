/**
 * Pesquisa por foto: validação e compressão no browser antes de enviar
 * ao Worker (que chama a IA de visão). A foto nunca é guardada — vai
 * comprimida, é identificada e descartada. Lógica pura testável aqui;
 * o canvas fica na página.
 */

export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Teto do ficheiro escolhido (antes de comprimir). */
export const MAX_FOTO_BYTES = 10 * 1024 * 1024;
/** Lado maior depois de comprimir — chega para identificar o produto. */
export const MAX_LADO_FOTO = 1024;

export function validarFoto(ficheiro: { type: string; size: number }): string | null {
  if (!(TIPOS_FOTO as readonly string[]).includes(ficheiro.type)) {
    return 'Essa foto não serve: usa uma imagem JPG, PNG ou WebP.';
  }
  if (ficheiro.size <= 0) return 'A foto está vazia. Tenta outra vez.';
  if (ficheiro.size > MAX_FOTO_BYTES) {
    return 'A foto é demasiado grande (máximo 10 MB). Tira outra com menos qualidade.';
  }
  return null;
}

/** Dimensões alvo mantendo proporção, sem ampliar imagens pequenas. */
export function dimensoesAlvo(
  largura: number,
  altura: number,
  maxLado = MAX_LADO_FOTO,
): { largura: number; altura: number } {
  if (largura <= 0 || altura <= 0) return { largura: 0, altura: 0 };
  const escala = Math.min(1, maxLado / Math.max(largura, altura));
  return {
    largura: Math.max(1, Math.round(largura * escala)),
    altura: Math.max(1, Math.round(altura * escala)),
  };
}

export interface ResultadoFoto {
  termo: string;
  descricao?: string;
}

/** Lê a resposta do Worker; qualquer formato estranho vira null. */
export function interpretarRespostaFoto(dados: unknown): ResultadoFoto | null {
  if (!dados || typeof dados !== 'object') return null;
  const corpo = dados as { ok?: unknown; termo?: unknown; descricao?: unknown };
  if (corpo.ok !== true || typeof corpo.termo !== 'string') return null;
  const termo = corpo.termo.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (termo.length < 2) return null;
  return {
    termo,
    descricao:
      typeof corpo.descricao === 'string' && corpo.descricao.trim()
        ? corpo.descricao.trim().slice(0, 200)
        : undefined,
  };
}

/** Mensagem de erro do Worker (PT) ou texto honesto por defeito. */
export function mensagemErroFoto(dados: unknown): string {
  if (dados && typeof dados === 'object') {
    const erro = (dados as { erro?: { mensagem?: unknown } }).erro;
    if (typeof erro?.mensagem === 'string' && erro.mensagem.trim()) {
      return erro.mensagem.trim().slice(0, 300);
    }
  }
  return 'Não consegui identificar a foto agora. Escreve ou fala o que procuras.';
}
