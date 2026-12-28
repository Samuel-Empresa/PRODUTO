import type { Resultado } from './busca';
import type { Negocio } from './tipos';

/** Lógica pura das abas de resultados (testável sem DOM). */

/** Aba Negócios: um cartão por negócio, sem duplicados, ordem mantida. */
export function negociosUnicos(resultados: Resultado[]): Negocio[] {
  const vistos = new Set<string>();
  const lista: Negocio[] = [];
  for (const r of resultados) {
    if (vistos.has(r.negocio.slug)) continue;
    vistos.add(r.negocio.slug);
    lista.push(r.negocio);
  }
  return lista;
}

export type OrdemProdutos = 'relevancia' | 'preco-asc' | 'preco-desc';

/** Aba Produtos: ordena por preço; preço a confirmar vai sempre para o fim. */
export function ordenarProdutos(
  resultados: Resultado[],
  ordem: OrdemProdutos,
): Resultado[] {
  if (ordem === 'relevancia') return [...resultados];
  const sinal = ordem === 'preco-asc' ? 1 : -1;
  return [...resultados].sort((a, b) => {
    const pa = a.produto.precoKz;
    const pb = b.produto.precoKz;
    if (pa == null && pb == null) return 0;
    if (pa == null) return 1;
    if (pb == null) return -1;
    return (pa - pb) * sinal;
  });
}

/** Negócios dos resultados que têm vídeo real registado (sem duplicados). */
export function negociosComVideo(resultados: Resultado[]): Negocio[] {
  return negociosUnicos(resultados).filter(
    (n) => typeof n.videoUrl === 'string' && n.videoUrl.trim().length > 0,
  );
}
