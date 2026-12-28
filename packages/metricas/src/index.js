// @produto/metricas — métricas simples para o dono do negócio
// (US-012/US-013): quantas pessoas viram a página do negócio
// ('visualizacao') e quantas tocaram em "Conversar WhatsApp"
// ('whatsapp').
//
// Privacidade por desenho: um evento é só { business_id, tipo,
// created_at }. Não há IP, user-agent, cookie, identificador de
// pessoa/dispositivo nem localização — nem na tabela
// (supabase/migrations/0005_metricas_negocio.sql), nem aqui: campos
// extra que venham na linha são ignorados e nunca chegam à saída.
// A saída são só contagens agregadas por negócio e por dia.
//
// Dias contam no fuso de Luanda (UTC+1, sem hora de verão): "hoje" e
// as janelas de 7/30 dias são dias de calendário de Luanda, para o
// dono ler "esta semana" como ele a vive.

/** Tipos de evento aceites. Qualquer outro é rejeitado. */
export const TIPOS_EVENTO = ['whatsapp', 'visualizacao'];

const DIA_MS = 24 * 60 * 60 * 1000;
const LUANDA_OFFSET_MS = 60 * 60 * 1000; // UTC+1 fixo

function paraData(valor) {
  if (valor instanceof Date) return valor;
  if (typeof valor === 'string' || typeof valor === 'number') {
    return new Date(valor);
  }
  return new Date(NaN);
}

// Dia de calendário em Luanda como número (dias desde a epoch),
// para comparar janelas sem confusões de fuso.
function diaLuanda(data) {
  return Math.floor((data.getTime() + LUANDA_OFFSET_MS) / DIA_MS);
}

function rotuloDia(dia) {
  // dia (Luanda) -> 'AAAA-MM-DD'
  return new Date(dia * DIA_MS).toISOString().slice(0, 10);
}

/**
 * Valida um evento cru. Devolve { business_id, tipo, created_at }
 * normalizado, ou null se inválido: business_id vazio/não-texto,
 * tipo fora de TIPOS_EVENTO, data ilegível ou no futuro (relógio
 * adiantado/abuso não inflaciona as contagens de hoje).
 */
export function validarEvento(evento, agora = new Date()) {
  if (!evento || typeof evento !== 'object') return null;
  const businessId = typeof evento.business_id === 'string'
    ? evento.business_id.trim() : '';
  if (!businessId) return null;
  if (!TIPOS_EVENTO.includes(evento.tipo)) return null;
  const quando = paraData(evento.created_at);
  const limite = paraData(agora);
  if (Number.isNaN(quando.getTime()) || Number.isNaN(limite.getTime())) {
    return null;
  }
  if (quando.getTime() > limite.getTime()) return null;
  return {
    business_id: businessId,
    tipo: evento.tipo,
    created_at: quando.toISOString(),
  };
}

function contagemVazia() {
  return { total: 0, ultimos7Dias: 0, ultimos30Dias: 0 };
}

function metricasVazias(businessId, hoje) {
  return {
    business_id: businessId,
    whatsapp: contagemVazia(),
    visualizacao: contagemVazia(),
    // Série diária dos últimos 30 dias (do mais antigo para hoje),
    // dias sem eventos incluídos com zero — pronta para um gráfico.
    serieDiaria: Array.from({ length: 30 }, (_, i) => ({
      dia: rotuloDia(hoje - 29 + i), whatsapp: 0, visualizacao: 0,
    })),
  };
}

/**
 * Agrega eventos de vários negócios.
 * Devolve { porNegocio: { [business_id]: metricas }, resumo } onde
 * metricas = { business_id, whatsapp: {total, ultimos7Dias,
 * ultimos30Dias}, visualizacao: {...}, serieDiaria: [{dia, whatsapp,
 * visualizacao} × 30] }. Eventos inválidos não contam; o resumo diz
 * quantos foram rejeitados (sem os mostrar).
 */
export function agregarMetricas(eventos, opcoes = {}) {
  const agora = paraData(opcoes.agora ?? new Date());
  const hoje = diaLuanda(Number.isNaN(agora.getTime()) ? new Date() : agora);
  const porNegocio = {};
  let validos = 0;
  let invalidos = 0;
  for (const cru of Array.isArray(eventos) ? eventos : []) {
    const evento = validarEvento(cru, agora);
    if (!evento) { invalidos += 1; continue; }
    validos += 1;
    const m = porNegocio[evento.business_id]
      ?? (porNegocio[evento.business_id] = metricasVazias(evento.business_id, hoje));
    const dia = diaLuanda(new Date(evento.created_at));
    const contagem = m[evento.tipo];
    contagem.total += 1;
    if (dia >= hoje - 6) contagem.ultimos7Dias += 1;
    if (dia >= hoje - 29) {
      contagem.ultimos30Dias += 1;
      m.serieDiaria[dia - (hoje - 29)][evento.tipo] += 1;
    }
  }
  return { porNegocio, resumo: { validos, invalidos } };
}

/**
 * Métricas de um só negócio (zeros se ainda não houver eventos).
 * Eventos de outros negócios são ignorados.
 */
export function metricasDoNegocio(eventos, businessId, opcoes = {}) {
  const { porNegocio } = agregarMetricas(
    (Array.isArray(eventos) ? eventos : [])
      .filter((e) => e && e.business_id === businessId),
    opcoes,
  );
  if (porNegocio[businessId]) return porNegocio[businessId];
  const agora = paraData(opcoes.agora ?? new Date());
  const hoje = diaLuanda(Number.isNaN(agora.getTime()) ? new Date() : agora);
  return metricasVazias(businessId, hoje);
}

/**
 * Eventos fictícios de demonstração (modo demo da área do dono),
 * determinísticos e relativos a `agora`, para o dono ver como a
 * secção fica sem dados reais. Marcados como fictícios na interface;
 * nunca são gravados em lado nenhum.
 */
export function eventosDemoMetricas(businessIds, agora = new Date()) {
  const base = paraData(agora);
  const inicio = Number.isNaN(base.getTime()) ? new Date() : base;
  const eventos = [];
  (Array.isArray(businessIds) ? businessIds : []).forEach((id, indice) => {
    if (typeof id !== 'string' || !id) return;
    // Padrão simples e estável: mais visualizações do que contactos,
    // espalhados pelos últimos 30 dias (alguns fora da janela de 7).
    for (let diasAtras = 0; diasAtras < 30; diasAtras += 1) {
      const quando = new Date(inicio.getTime() - diasAtras * DIA_MS);
      const visualizacoes = (diasAtras + indice * 2) % 4; // 0–3 por dia
      const contactos = (diasAtras + indice) % 5 === 0 ? 1 : 0;
      for (let i = 0; i < visualizacoes; i += 1) {
        eventos.push({ business_id: id, tipo: 'visualizacao', created_at: quando.toISOString() });
      }
      for (let i = 0; i < contactos; i += 1) {
        eventos.push({ business_id: id, tipo: 'whatsapp', created_at: quando.toISOString() });
      }
    }
    // Um par de eventos antigos: contam no total, fora dos 30 dias.
    eventos.push({
      business_id: id, tipo: 'whatsapp',
      created_at: new Date(inicio.getTime() - 45 * DIA_MS).toISOString(),
    });
    eventos.push({
      business_id: id, tipo: 'visualizacao',
      created_at: new Date(inicio.getTime() - 45 * DIA_MS).toISOString(),
    });
  });
  return eventos;
}
