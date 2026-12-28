// Tipos de @produto/metricas (a implementação é JS puro em index.js).
export const TIPOS_EVENTO: string[];

export interface EventoNegocio {
  business_id: string;
  tipo: 'whatsapp' | 'visualizacao';
  created_at: string;
}

export interface ContagemMetrica {
  total: number;
  ultimos7Dias: number;
  ultimos30Dias: number;
}

export interface MetricasNegocio {
  business_id: string;
  whatsapp: ContagemMetrica;
  visualizacao: ContagemMetrica;
  serieDiaria: { dia: string; whatsapp: number; visualizacao: number }[];
}

export function validarEvento(
  evento: unknown, agora?: Date | string,
): EventoNegocio | null;
export function agregarMetricas(
  eventos: unknown[],
  opcoes?: { agora?: Date | string },
): {
  porNegocio: Record<string, MetricasNegocio>;
  resumo: { validos: number; invalidos: number };
};
export function metricasDoNegocio(
  eventos: unknown[], businessId: string,
  opcoes?: { agora?: Date | string },
): MetricasNegocio;
export function eventosDemoMetricas(
  businessIds: string[], agora?: Date | string,
): EventoNegocio[];
