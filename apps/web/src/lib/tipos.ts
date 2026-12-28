import type { HorarioEstruturado } from './horario';

export type { HorarioEstruturado };

export interface Produto {
  id: string;
  nome: string;
  tipo: 'produto' | 'servico';
  precoKz: number | null;
  unidade?: string;
  /** stock registado pelo dono; null/ausente = não registado (sem selo) */
  stock?: number | null;
  descricao?: string;
  /** foto real do produto (Payload/CMS); sem ela, capa CSS (lib/capa.ts) */
  fotoUrl?: string;
  /** condições do produto escritas pelo dono, separadas da descrição */
  condicoes?: string;
  tags: string[];
}

export interface Negocio {
  id: string;
  slug: string;
  nome: string;
  categoria: string;
  descricao?: string;
  /** foto real do negócio (Payload/CMS); sem ela, capa CSS (lib/capa.ts) */
  fotoUrl?: string;
  bairro?: string;
  municipio?: string;
  cidade: string;
  endereco?: string;
  /** texto legível do horário ("Seg–Sáb 08h–20h") ou texto livre antigo */
  horario?: string;
  /** horário estruturado validado (lib/horario.ts), para o selo aberto/fechado */
  horarioEstruturado?: HorarioEstruturado;
  whatsapp?: string;
  /** telefone alternativo de voz, preenchido pelo dono (lib/contato.ts) */
  telefone?: string;
  /** condições públicas escritas pelo dono (área do dono) */
  condicoesEntrega?: string;
  condicoesGarantia?: string;
  promocao?: string;
  /** prazo da promoção em ISO, se o dono definiu um */
  promocaoAte?: string;
  /** vídeo real do negócio (YouTube/Vimeo; lib/video.ts valida o embed) */
  videoUrl?: string;
  /** links públicos opcionais do dono (lib/links.ts valida) */
  termosUrl?: string;
  livroReclamacoesUrl?: string;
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
