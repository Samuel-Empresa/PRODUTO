/**
 * Disponibilidade pública do produto, a partir do stock que o dono
 * regista na área do dono (`products.stock`).
 *
 * Antes o stock caía fora do mapeamento da web pública: um produto
 * que o dono marcava esgotado (stock 0, "Esgotado" na área dele)
 * aparecia nos cartões e na página do negócio como se estivesse
 * disponível, podia ganhar o "mais barato" e o cliente só descobria
 * no WhatsApp — ou depois da viagem.
 *
 * Regras simples, sem inventar:
 * - serviço nunca tem selo de stock (stock não se aplica);
 * - sem stock registado (null) não há selo — não se afirma nada;
 * - stock 0 = "Esgotado"; stock > 0 = "Em stock", sem mostrar o
 *   número exacto (é informação do negócio, não do cliente).
 */

export type EstadoStock = 'esgotado' | 'em-stock';

export interface ProdutoStock {
  tipo?: string;
  stock?: number | null;
}

export function estadoStock(produto: ProdutoStock): EstadoStock | null {
  if (!produto || produto.tipo === 'servico') return null;
  const stock = produto.stock;
  if (typeof stock !== 'number' || !Number.isFinite(stock) || stock < 0) {
    return null;
  }
  return stock === 0 ? 'esgotado' : 'em-stock';
}

export function estaEsgotado(produto: ProdutoStock): boolean {
  return estadoStock(produto) === 'esgotado';
}

export function rotuloStock(produto: ProdutoStock): string | null {
  const estado = estadoStock(produto);
  if (estado === 'esgotado') return 'Esgotado';
  if (estado === 'em-stock') return 'Em stock';
  return null;
}

/**
 * Esgotados para o fim, mantendo a ordem relativa dos outros:
 * continuam visíveis (o cliente pode perguntar quando volta), mas
 * nunca à frente de uma opção que se pode comprar — em especial no
 * "mais barato", onde o preço mais baixo sem stock enganava.
 */
export function esgotadosParaOFim<T extends { produto: ProdutoStock }>(
  resultados: T[],
): T[] {
  const disponiveis = resultados.filter((r) => !estaEsgotado(r.produto));
  if (disponiveis.length === resultados.length) return resultados;
  const esgotados = resultados.filter((r) => estaEsgotado(r.produto));
  return [...disponiveis, ...esgotados];
}
