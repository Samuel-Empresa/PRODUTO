import type { Negocio } from './tipos';

/**
 * Sugestões enquanto escreve (autocomplete) a partir do catálogo real
 * carregado — produtos, negócios, categorias e bairros que existem.
 * Nunca sugere termos inventados: se não está no catálogo, não aparece.
 */

export interface Sugestao {
  texto: string;
  tipo: 'produto' | 'negocio' | 'categoria' | 'bairro';
  detalhe?: string;
}

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function sugestoesDoCatalogo(
  negocios: Negocio[],
  texto: string,
  limite = 8,
): Sugestao[] {
  const q = normalizar(texto);
  if (q.length < 2) return [];
  const vistos = new Set<string>();
  const comeco: Sugestao[] = [];
  const contem: Sugestao[] = [];

  const juntar = (s: Sugestao) => {
    const chave = normalizar(s.texto);
    if (!chave || chave === q || vistos.has(chave)) return;
    if (chave.startsWith(q)) {
      vistos.add(chave);
      comeco.push(s);
    } else if (chave.includes(q) || chave.split(/\s+/).some((p) => p.startsWith(q))) {
      vistos.add(chave);
      contem.push(s);
    }
  };

  for (const n of negocios) {
    for (const p of n.produtos) {
      juntar({ texto: p.nome, tipo: 'produto', detalhe: n.nome });
    }
  }
  for (const n of negocios) {
    juntar({ texto: n.nome, tipo: 'negocio', detalhe: n.bairro });
    juntar({ texto: n.categoria, tipo: 'categoria' });
    if (n.bairro) juntar({ texto: n.bairro, tipo: 'bairro' });
  }
  return [...comeco, ...contem].slice(0, limite);
}
