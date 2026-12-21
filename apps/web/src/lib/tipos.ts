export interface Produto {
  id: string;
  nome: string;
  tipo: 'produto' | 'servico';
  precoKz: number | null;
  unidade?: string;
  descricao?: string;
  tags: string[];
}

export interface Negocio {
  id: string;
  slug: string;
  nome: string;
  categoria: string;
  descricao?: string;
  bairro?: string;
  municipio?: string;
  cidade: string;
  endereco?: string;
  horario?: string;
  whatsapp?: string;
  latitude?: number | null;
  longitude?: number | null;
  tags: string[];
  produtos: Produto[];
  /** true quando vem dos dados fictícios de exemplo */
  exemplo?: boolean;
}

export type FonteDados = 'supabase' | 'exemplo';

export interface Catalogo {
  negocios: Negocio[];
  fonte: FonteDados;
}
