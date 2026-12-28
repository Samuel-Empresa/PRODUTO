/**
 * Horário dos negócios na web pública: texto legível + estado
 * aberto/fechado agora.
 *
 * Formato gravado pelo registo/dono (packages/registo validarHorario,
 * coluna businesses.horario jsonb):
 *   { seg: { abre: '08:00', fecha: '20:00' }, ..., sab: {...} }
 * Dias ausentes = fechado nesse dia. 24h = todos os dias
 * { abre: '00:00', fecha: '24:00' }.
 *
 * O registo rejeita fechar antes de abrir, por isso dados reais não
 * têm fecho depois da meia-noite; mesmo assim este módulo trata-o
 * (fecha < abre = fecha no dia seguinte a essa hora), para um horário
 * inserido à mão na base não mostrar estado errado.
 *
 * A hora de referência é sempre Africa/Luanda (UTC+1, sem horário de
 * verão), independentemente do fuso do telemóvel de quem visita:
 * um negócio em Luanda abre/fecha pela hora de Luanda.
 *
 * Sem dados estruturados válidos não se inventa nada: texto e estado
 * devolvem undefined e a página não mostra selo (o horário em texto
 * livre, quando existe, continua a ser mostrado tal como está).
 */

export type DiaSemana = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export interface IntervaloHorario {
  /** "HH:MM" entre 00:00 e 23:59 */
  abre: string;
  /** "HH:MM" entre 00:01 e 24:00; menor que abre = fecha no dia seguinte */
  fecha: string;
}

export type HorarioEstruturado = Partial<Record<DiaSemana, IntervaloHorario>>;

export const ORDEM_DIAS: DiaSemana[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

const NOMES_CURTOS: Record<DiaSemana, string> = {
  seg: 'Seg', ter: 'Ter', qua: 'Qua', qui: 'Qui', sex: 'Sex', sab: 'Sáb', dom: 'Dom',
};

const NOMES_LONGOS: Record<DiaSemana, string> = {
  seg: 'segunda-feira', ter: 'terça-feira', qua: 'quarta-feira',
  qui: 'quinta-feira', sex: 'sexta-feira', sab: 'sábado', dom: 'domingo',
};

const MINUTOS_DIA = 24 * 60;

/** "08:00" → 480; null se não for HH:MM válido (24:00 só com permitir24). */
function horaParaMinutos(valor: unknown, permitir24: boolean): number | null {
  if (typeof valor !== 'string') return null;
  const m = valor.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (min > 59 || h > 24 || (h === 24 && (min !== 0 || !permitir24))) return null;
  return h * 60 + min;
}

const minutosParaHora = (min: number): string =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Valida e normaliza um horário estruturado desconhecido (jsonb da
 * base, JSON de exemplo, data-attribute). Devolve undefined quando não
 * há nenhum dia válido — ou quando algum dia presente está malformado
 * (mostrar metade do horário podia dizer "fechado" num dia aberto).
 * Chaves desconhecidas são ignoradas (compatibilidade futura).
 * fecha "00:00" normaliza para "24:00" (fecha à meia-noite, como no
 * registo: "08h–00h").
 *
 * Também aceita o formato antigo da seed de exemplo
 * ({ seg_sab: '07:00-20:00' }, e { seg: '08:00-20:00' }), que é o que
 * os negócios de exemplo na base têm hoje: intervalo fechado
 * HH:MM-HH:MM, sem ambiguidade. Texto livre continua de fora.
 */
export function analisarHorario(valor: unknown): HorarioEstruturado | undefined {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return undefined;
  const entrada = valor as Record<string, unknown>;
  const resultado: HorarioEstruturado = {};

  const registar = (dia: DiaSemana, abreMin: number, fechaMinBruto: number): boolean => {
    const fechaMin = fechaMinBruto === 0 ? MINUTOS_DIA : fechaMinBruto;
    if (fechaMin === abreMin) return false; // intervalo vazio/ambíguo
    const intervalo = { abre: minutosParaHora(abreMin), fecha: minutosParaHora(fechaMin) };
    const existente = resultado[dia];
    if (existente && (existente.abre !== intervalo.abre || existente.fecha !== intervalo.fecha)) {
      return false; // mesmo dia com dois horários diferentes: não adivinhar
    }
    resultado[dia] = intervalo;
    return true;
  };

  // "07:00-20:00" → [abreMin, fechaMin]; null se não for esse formato.
  const intervaloTextoAntigo = (bruto: unknown): [number, number] | null => {
    if (typeof bruto !== 'string') return null;
    const m = bruto.trim().match(/^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})$/);
    if (!m) return null;
    const abreMin = horaParaMinutos(m[1], false);
    const fechaMin = horaParaMinutos(m[2], true);
    return abreMin === null || fechaMin === null ? null : [abreMin, fechaMin];
  };

  for (const [chave, bruto] of Object.entries(entrada)) {
    if (bruto === undefined || bruto === null) continue;
    if ((ORDEM_DIAS as string[]).includes(chave)) {
      const dia = chave as DiaSemana;
      const antigo = intervaloTextoAntigo(bruto);
      if (antigo) {
        if (!registar(dia, antigo[0], antigo[1])) return undefined;
        continue;
      }
      if (typeof bruto !== 'object' || Array.isArray(bruto)) return undefined;
      const { abre, fecha } = bruto as Record<string, unknown>;
      const abreMin = horaParaMinutos(abre, false);
      const fechaMin = horaParaMinutos(fecha, true);
      if (abreMin === null || fechaMin === null) return undefined;
      if (!registar(dia, abreMin, fechaMin)) return undefined;
      continue;
    }
    const intervaloDias = chave.match(/^([a-z]{3})_([a-z]{3})$/);
    if (intervaloDias
      && (ORDEM_DIAS as string[]).includes(intervaloDias[1])
      && (ORDEM_DIAS as string[]).includes(intervaloDias[2])) {
      const inicio = ORDEM_DIAS.indexOf(intervaloDias[1] as DiaSemana);
      const fim = ORDEM_DIAS.indexOf(intervaloDias[2] as DiaSemana);
      const antigo = intervaloTextoAntigo(bruto);
      if (fim < inicio || !antigo) return undefined;
      for (let i = inicio; i <= fim; i++) {
        if (!registar(ORDEM_DIAS[i], antigo[0], antigo[1])) return undefined;
      }
    }
    // Outras chaves (ex.: texto) são ignoradas.
  }

  // Devolver por ordem seg..dom, venha a entrada como vier.
  const ordenado: HorarioEstruturado = {};
  for (const dia of ORDEM_DIAS) {
    if (resultado[dia]) ordenado[dia] = resultado[dia];
  }
  return Object.keys(ordenado).length ? ordenado : undefined;
}

/** "08:00" → "08h"; "08:30" → "08h30"; "24:00" → "24h". */
function horaCurta(hora: string): string {
  return hora.replace(/:00$/, 'h').replace(':', 'h');
}

function intervaloTexto(intervalo: IntervaloHorario): string {
  if (intervalo.abre === '00:00' && intervalo.fecha === '24:00') return '24h';
  return `${horaCurta(intervalo.abre)}–${horaCurta(intervalo.fecha)}`;
}

/**
 * Texto legível em português simples, agrupando dias com o mesmo
 * intervalo: "Seg–Sáb 08h–20h", "Todos os dias 07h–22h", "24h",
 * "Seg–Sex 08h–18h · Sáb 09h–14h". undefined sem dados válidos.
 * (packages/dono horarioParaTexto devolve '' para dias com horas
 * diferentes porque serve para editar; aqui, para mostrar, agrupamos.)
 */
export function horarioParaTexto(valor: unknown): string | undefined {
  const horario = analisarHorario(valor);
  if (!horario) return undefined;
  const dias = ORDEM_DIAS.filter((d) => horario[d]);
  const primeiro = horario[dias[0]]!;
  const todosIguais = dias.every(
    (d) => horario[d]!.abre === primeiro.abre && horario[d]!.fecha === primeiro.fecha,
  );
  if (dias.length === 7 && todosIguais) {
    const intervalo = intervaloTexto(primeiro);
    return intervalo === '24h' ? '24h' : `Todos os dias ${intervalo}`;
  }
  // Agrupar por intervalo, grupos ordenados pelo primeiro dia.
  const grupos = new Map<string, { intervalo: IntervaloHorario; dias: DiaSemana[] }>();
  for (const dia of dias) {
    const intervalo = horario[dia]!;
    const chave = `${intervalo.abre}-${intervalo.fecha}`;
    const grupo = grupos.get(chave) ?? { intervalo, dias: [] };
    grupo.dias.push(dia);
    grupos.set(chave, grupo);
  }
  return [...grupos.values()]
    .map(({ intervalo, dias: diasGrupo }) => {
      const indices = diasGrupo.map((d) => ORDEM_DIAS.indexOf(d));
      const seguidos = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
      const rotulo = seguidos && diasGrupo.length > 1
        ? `${NOMES_CURTOS[diasGrupo[0]]}–${NOMES_CURTOS[diasGrupo[diasGrupo.length - 1]]}`
        : diasGrupo.map((d) => NOMES_CURTOS[d]).join(', ');
      return `${rotulo} ${intervaloTexto(intervalo)}`;
    })
    .join(' · ');
}

export interface EstadoHorario {
  aberto: boolean;
  /** "Aberto agora · fecha às 20h" / "Fechado · abre amanhã às 08h" */
  texto: string;
}

/** Dia (índice em ORDEM_DIAS) e minutos do dia, na hora de Luanda. */
function agoraEmLuanda(agora: Date): { dia: number; minutos: number } | null {
  if (!(agora instanceof Date) || Number.isNaN(agora.getTime())) return null;
  // Luanda é UTC+1 todo o ano: somar 1h e ler os campos UTC.
  const luanda = new Date(agora.getTime() + 60 * 60 * 1000);
  return {
    dia: (luanda.getUTCDay() + 6) % 7, // getUTCDay: 0=dom … 6=sáb
    minutos: luanda.getUTCHours() * 60 + luanda.getUTCMinutes(),
  };
}

function quando(
  diaOffset: number,
  minutos: number,
  hoje: number,
  dizerHoje: boolean,
): string {
  const hora = minutos === 0 ? 'à meia-noite' : `às ${horaCurta(minutosParaHora(minutos))}`;
  // "fecha às 20h" (hoje é óbvio); "abre hoje às 08h" (distingue de amanhã).
  if (diaOffset === 0) return dizerHoje ? `hoje ${hora}` : hora;
  if (diaOffset === 1) return `amanhã ${hora}`;
  return `${NOMES_LONGOS[ORDEM_DIAS[(hoje + diaOffset) % 7]]} ${hora}`;
}

/**
 * Estado agora (hora de Luanda): aberto/fechado com a próxima mudança.
 * undefined sem horário estruturado válido — sem dados, sem selo.
 *
 * Trabalha numa linha do tempo de intervalos absolutos (ontem até
 * daqui a 7 dias, em minutos desde hoje às 00:00 de Luanda), fundindo
 * intervalos que se tocam: trata fecho depois da meia-noite, 24h e
 * dias seguidos sem fechar pelo meio.
 */
export function estadoHorario(
  valor: unknown,
  agora: Date = new Date(),
): EstadoHorario | undefined {
  const horario = analisarHorario(valor);
  const ref = agoraEmLuanda(agora);
  if (!horario || !ref) return undefined;

  const intervalos: { inicio: number; fim: number }[] = [];
  for (let offset = -1; offset <= 7; offset++) {
    const intervalo = horario[ORDEM_DIAS[(((ref.dia + offset) % 7) + 7) % 7]];
    if (!intervalo) continue;
    const abre = horaParaMinutos(intervalo.abre, false)!;
    let fecha = horaParaMinutos(intervalo.fecha, true)!;
    if (fecha <= abre) fecha += MINUTOS_DIA; // fecha depois da meia-noite
    intervalos.push({ inicio: offset * MINUTOS_DIA + abre, fim: offset * MINUTOS_DIA + fecha });
  }
  intervalos.sort((a, b) => a.inicio - b.inicio);
  const fundidos: { inicio: number; fim: number }[] = [];
  for (const intervalo of intervalos) {
    const ultimo = fundidos[fundidos.length - 1];
    if (ultimo && intervalo.inicio <= ultimo.fim) {
      ultimo.fim = Math.max(ultimo.fim, intervalo.fim);
    } else {
      fundidos.push({ ...intervalo });
    }
  }

  const agoraMin = ref.minutos;
  const atual = fundidos.find((i) => agoraMin >= i.inicio && agoraMin < i.fim);
  if (atual) {
    if (atual.fim - atual.inicio >= 7 * MINUTOS_DIA) {
      return { aberto: true, texto: 'Aberto agora · 24h' };
    }
    // fim exatamente à meia-noite pertence ao dia que termina.
    const diaFecha = Math.floor((atual.fim - 1) / MINUTOS_DIA);
    const horaFecha = atual.fim % MINUTOS_DIA;
    const detalhe = `fecha ${quando(diaFecha, horaFecha, ref.dia, false)}`;
    return { aberto: true, texto: `Aberto agora · ${detalhe}` };
  }

  const proximo = fundidos.find((i) => i.inicio > agoraMin);
  if (!proximo) return undefined; // não acontece com ≥1 dia/semana, mas não inventar
  const diaAbre = Math.floor(proximo.inicio / MINUTOS_DIA);
  return {
    aberto: false,
    texto: `Fechado · abre ${quando(diaAbre, proximo.inicio % MINUTOS_DIA, ref.dia, true)}`,
  };
}

/**
 * Preenche os selos `[data-horario-estado]` já renderizados (o JSON do
 * horário estruturado vai no atributo; o estado só pode ser calculado
 * no cliente, à hora da visita). Sem estado válido o selo fica
 * escondido — nunca se mostra um selo errado vindo do build.
 * Só toca no DOM quando algo muda (o MutationObserver de ligarHorarios
 * não entra em ciclo).
 */
export function preencherSelosHorario(
  raiz: ParentNode = document,
  agora: Date = new Date(),
): void {
  for (const selo of raiz.querySelectorAll<HTMLElement>('[data-horario-estado]')) {
    let estado: EstadoHorario | undefined;
    try {
      estado = estadoHorario(JSON.parse(selo.getAttribute('data-horario-estado') ?? ''), agora);
    } catch {
      estado = undefined;
    }
    const texto = estado?.texto ?? '';
    if (selo.textContent !== texto) selo.textContent = texto;
    const escondido = !estado;
    if (selo.hidden !== escondido) selo.hidden = escondido;
    selo.classList.toggle('aberto', estado?.aberto === true);
    selo.classList.toggle('fechado', estado?.aberto === false);
  }
}

/**
 * Liga os selos de horário na página: preenche ao carregar, apanha
 * cartões/detalhe re-renderizados no cliente (busca, página do
 * negócio) via MutationObserver e actualiza de minuto a minuto para
 * o estado não ficar velho com a página aberta.
 */
export function ligarHorarios(raiz: Document = document): void {
  preencherSelosHorario(raiz);
  if (typeof MutationObserver !== 'undefined' && raiz.body) {
    let agendado = false;
    const observador = new MutationObserver(() => {
      if (agendado) return;
      agendado = true;
      queueMicrotask(() => {
        agendado = false;
        preencherSelosHorario(raiz);
      });
    });
    observador.observe(raiz.body, { childList: true, subtree: true });
  }
  setInterval(() => preencherSelosHorario(raiz), 60 * 1000);
}
