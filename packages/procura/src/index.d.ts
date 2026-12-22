// Tipos de @produto/procura (a implementação é JS puro em index.js).
export const MINIMO_PRIVACIDADE: number;
export const MAX_RESULTADOS_FRACO: number;
export const CATEGORIAS_CAPTURA: Record<string, {
  nome: string;
  prioridade: number | null;
  tipoNegocio: string;
  termos: string[];
}>;

export interface ConsultaNormalizada {
  termo: string;
  termos: string[];
  bairro: string | null;
  categoria: string;
}

export interface GrupoProcura {
  termo: string;
  termos?: string[];
  bairro?: string | null;
  categoria: string | null;
  nome?: string;
  buscas: number;
  semResultado: number;
  poucosResultados: number;
  ultimaProcura: string | null;
  primeiraProcura: string | null;
  pontos: number;
  motivos: string[];
  sugestao?: string;
}

export interface LinhaBusca {
  query?: string;
  consulta?: string;
  termo?: string;
  resultados?: number | string | null;
  results?: number | string | null;
  created_at?: string | Date | null;
  bairro?: string | null;
}

export function categoriaDoTermo(termosCanonicos: string[]): string;
export function limparDadosPessoais(texto: unknown): string;
export function normalizarConsultaProcura(
  consulta: unknown, bairroIndicado?: string | null,
): ConsultaNormalizada | null;
export function sugestaoCaptura(grupo: {
  categoria: string; termo: string; bairro?: string | null;
}): string;
export function pontuarGrupo(
  grupo: Partial<GrupoProcura>, agora?: Date | string,
): { pontos: number; motivos: string[] };
export function prioridadesCaptura(
  buscas: LinhaBusca[],
  opcoes?: {
    minimoContagem?: number;
    maxResultados?: number;
    limite?: number;
    agora?: Date | string;
  },
): {
  prioridades: GrupoProcura[];
  porCategoria: GrupoProcura[];
  porBairro: GrupoProcura[];
  resumo: {
    totalRecebidas: number;
    consideradas: number;
    excluidasComResultados: number;
    invalidas: number;
    semBairroIndicado: number;
    gruposOcultosPrivacidade: number;
    buscasOcultasPrivacidade: number;
    minimoContagem: number;
    maxResultados: number;
  };
};
