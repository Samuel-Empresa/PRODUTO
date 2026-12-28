import type { Resultado } from './busca';

/**
 * Assistente IA básico (chat de texto na página inicial).
 *
 * Regra dura: o assistente NUNCA inventa negócios nem preços. O fluxo é:
 * 1. A busca local existente (MiniSearch + intenção) encontra candidatos
 *    reais do catálogo carregado (Supabase ou exemplo marcado).
 * 2. Esses candidatos (só id/nome/negócio/categoria/preço/distância — sem
 *    WhatsApp nem dados privados) vão para o Worker
 *    (POST /api/busca-ia), que ordena e resume. Contrato provado contra o
 *    Worker real: { pergunta, candidatos, limite, localizacao? } ->
 *    { ok, resultados: [{ id, ... }], resumo, sugestoes, fonte }.
 * 3. A resposta do Worker só é aceite se os ids devolvidos forem um
 *    subconjunto dos candidatos enviados E se todos os preços mencionados
 *    no resumo existirem nos candidatos (ou na pergunta). Caso contrário
 *    descarta-se o resumo e usa-se o resumo local.
 * 4. Se o Worker falhar (sem rede, sem secrets de IA, timeout, erro),
 *    responde o resumo local determinístico a partir dos mesmos
 *    resultados reais. Sem resultados: diz que não encontrou e sugere
 *    reformular — sem chamar o Worker (ele só ordena candidatos, não
 *    conhece negócios fora do catálogo enviado).
 *
 * A interface mostra sempre os cartões locais (dados do catálogo), nunca
 * campos vindos do Worker/IA.
 */

export const WORKER_URL_PADRAO = 'https://catalogo-worker.samuel-empresa.workers.dev';

export function urlWorker(): string {
  const configurada = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env?.PUBLIC_WORKER_URL;
  return (configurada?.trim() || WORKER_URL_PADRAO).replace(/\/$/, '');
}

export interface CandidatoWorker {
  id: string;
  nome: string;
  negocio: string;
  categoria: string;
  preco_kz: number | null;
  distancia_km: number | null;
  /** stock do dono (o Worker já o saneia/usa); null = não registado */
  stock: number | null;
}

/** Id estável candidato = negócio::produto, para mapear a resposta de volta. */
export function idCandidato(r: Resultado): string {
  return `${r.negocio.id}::${r.produto.id}`;
}

export function candidatosParaWorker(resultados: Resultado[]): CandidatoWorker[] {
  return resultados.slice(0, 50).map((r) => ({
    id: idCandidato(r),
    nome: r.produto.nome,
    negocio: r.negocio.nome,
    categoria: r.negocio.categoria,
    preco_kz: r.produto.precoKz,
    distancia_km: r.distanciaKm,
    stock: typeof r.produto.stock === 'number' ? r.produto.stock : null,
  }));
}

function formatarKz(preco: number | null | undefined): string {
  if (preco === null || preco === undefined || Number.isNaN(preco)) {
    return 'preço a confirmar';
  }
  return `${Math.round(preco).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} Kz`;
}

/** Resumo local, só a partir de resultados reais do catálogo. */
export function resumoLocalAssistente(pergunta: string, resultados: Resultado[]): string {
  if (!resultados.length) {
    return (
      `Não encontrei nada no catálogo para “${pergunta}”. ` +
      'Tenta reformular com outras palavras — por exemplo o nome do produto ' +
      '(“arroz”, “barbearia”, “telemóvel”), o bairro ou um preço máximo.'
    );
  }
  const primeiro = resultados[0];
  const onde = [primeiro.negocio.nome, primeiro.negocio.bairro].filter(Boolean).join(', ');
  const base =
    resultados.length === 1
      ? `Encontrei 1 opção no catálogo: ${primeiro.produto.nome} em ${onde}, por ${formatarKz(primeiro.produto.precoKz)}.`
      : `Encontrei ${resultados.length} opções no catálogo. A primeira é ${primeiro.produto.nome} em ${onde}, por ${formatarKz(primeiro.produto.precoKz)}.`;
  return `${base} Vê os cartões abaixo e confirma preço e disponibilidade no WhatsApp do negócio.`;
}

/** Preços (em Kz) mencionados num texto: "750 KZ", "3.400 kz", "150 mil". */
export function precosMencionados(texto: string): number[] {
  const precos: number[] = [];
  const padrao = /(\d[\d.\s]*\d|\d)\s*(mil\s*)?(kz|kwanzas?)\b/gi;
  for (const m of texto.matchAll(padrao)) {
    const base = Number(m[1].replace(/[.\s]/g, ''));
    if (Number.isFinite(base)) precos.push(m[2] ? base * 1000 : base);
  }
  return precos;
}

/**
 * Contactos/links num texto da IA: nunca são aceites. A IA só resume o
 * catálogo; WhatsApp/localização vêm dos cartões locais, não do texto.
 * Apanha URL, e-mail, link markdown e sequências tipo telefone
 * (9+ dígitos com separadores, ex.: +244 923 456 789).
 */
export function contemContactoInventado(texto: string): boolean {
  if (/https?:\/\/|www\.|\[[^\]]*\]\([^)]*\)|[\w.+-]+@[\w-]+\.[\w.]+/i.test(texto)) return true;
  const sequencias = texto.match(/\+?\d[\d\s.-]{7,}\d/g) ?? [];
  return sequencias.some((s) => s.replace(/\D/g, '').length >= 9);
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Negrito **assim** sobre texto já escapado; o resto fica literal. */
function negritoSeguro(linhaEscapada: string): string {
  return linhaEscapada.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

/**
 * Enquadramento da resposta (IA real ou resumo local, o mesmo):
 * markdown LIMITADO e seguro — parágrafos, lista simples com "- " e
 * **negrito**. Tudo é escapado antes: HTML cru da IA nunca entra na
 * página; títulos/links/tabelas ficam como texto literal ou caem na
 * validação. Contrato pedido ao Worker em apps/worker (mensagensResumo).
 */
export function renderizarRespostaSegura(texto: string): string {
  const blocos = String(texto ?? '').trim().split(/\n{2,}/).filter(Boolean);
  return blocos
    .map((bloco) => {
      const linhas = bloco.split('\n').map((l) => l.trim()).filter(Boolean);
      const itens = linhas.filter((l) => /^[-•]\s+/.test(l));
      if (itens.length && itens.length === linhas.length) {
        const lis = itens
          .map((l) => `<li>${negritoSeguro(escaparHtml(l.replace(/^[-•]\s+/, '')))}</li>`)
          .join('');
        return `<ul class="resposta-lista">${lis}</ul>`;
      }
      // Bloco misto: linhas de lista seguidas viram lista, resto parágrafo.
      let html = '';
      let lista: string[] = [];
      const fecharLista = () => {
        if (lista.length) {
          html += `<ul class="resposta-lista">${lista.join('')}</ul>`;
          lista = [];
        }
      };
      for (const linha of linhas) {
        if (/^[-•]\s+/.test(linha)) {
          lista.push(`<li>${negritoSeguro(escaparHtml(linha.replace(/^[-•]\s+/, '')))}</li>`);
        } else {
          fecharLista();
          html += `<p>${negritoSeguro(escaparHtml(linha))}</p>`;
        }
      }
      fecharLista();
      return html;
    })
    .join('');
}

export interface RespostaWorker {
  ok?: unknown;
  resultados?: unknown;
  resumo?: unknown;
  sugestoes?: unknown;
  fonte?: unknown;
}

/**
 * Valida a resposta do Worker contra os candidatos enviados.
 * Devolve os resultados locais reordenados + resumo aceite, ou null se a
 * resposta não for de confiança (ids estranhos, preços inventados, formato
 * inesperado) — nesse caso quem chama usa o resumo local.
 */
export function validarRespostaWorker(
  dados: unknown,
  pergunta: string,
  resultados: Resultado[],
): { resultados: Resultado[]; resumo: string; sugestoes: string[]; fonte: string } | null {
  if (!dados || typeof dados !== 'object') return null;
  const corpo = dados as RespostaWorker;
  if (corpo.ok !== true || !Array.isArray(corpo.resultados)) return null;
  if (typeof corpo.resumo !== 'string' || !corpo.resumo.trim()) return null;

  const porId = new Map(resultados.map((r) => [idCandidato(r), r]));
  const ordenados: Resultado[] = [];
  for (const item of corpo.resultados) {
    const id =
      item && typeof item === 'object' ? String((item as { id?: unknown }).id ?? '') : '';
    const local = porId.get(id);
    if (!local) return null; // id que não enviámos: não confiar em nada
    if (!ordenados.includes(local)) ordenados.push(local);
  }
  if (resultados.length && !ordenados.length) return null;

  // Preços no resumo têm de existir nos candidatos ou na própria pergunta.
  const precosValidos = new Set<number>([
    ...resultados
      .map((r) => r.produto.precoKz)
      .filter((p): p is number => p !== null && p !== undefined),
    ...precosMencionados(pergunta),
  ]);
  if (precosMencionados(corpo.resumo).some((p) => !precosValidos.has(p))) return null;
  // Links/telefones/e-mails no texto da IA: invenção ou injeção — rejeita.
  if (contemContactoInventado(corpo.resumo)) return null;

  const sugestoes = Array.isArray(corpo.sugestoes)
    ? corpo.sugestoes
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 80))
        .filter((s) => !contemContactoInventado(s))
        .slice(0, 3)
    : [];
  return {
    resultados: ordenados,
    resumo: corpo.resumo.trim().slice(0, 900),
    sugestoes,
    fonte: typeof corpo.fonte === 'string' ? corpo.fonte : 'worker',
  };
}

export interface RespostaAssistente {
  resultados: Resultado[];
  resumo: string;
  sugestoes: string[];
  /** 'ia' | 'local' (Worker sem IA) | 'need_cache' | 'fallback-local' */
  fonte: string;
}

/**
 * Pergunta ao Worker com os candidatos locais; qualquer falha cai para o
 * resumo local. Nunca lança.
 */
export async function perguntarAssistente(
  pergunta: string,
  resultados: Resultado[],
  opcoes: {
    urlBase?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    posicao?: { latitude: number; longitude: number } | null;
  } = {},
): Promise<RespostaAssistente> {
  const fallback: RespostaAssistente = {
    resultados,
    resumo: resumoLocalAssistente(pergunta, resultados),
    sugestoes: [],
    fonte: 'fallback-local',
  };
  if (!resultados.length) return fallback; // sem candidatos, o Worker nada acrescenta

  const fetchImpl = opcoes.fetchImpl ?? fetch;
  try {
    const resposta = await fetchImpl(`${(opcoes.urlBase ?? urlWorker()).replace(/\/$/, '')}/api/busca-ia`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        pergunta: pergunta.slice(0, 300),
        candidatos: candidatosParaWorker(resultados),
        limite: Math.min(resultados.length, 20),
        ...(opcoes.posicao
          ? { localizacao: { lat: opcoes.posicao.latitude, lng: opcoes.posicao.longitude } }
          : {}),
      }),
      // IA gratuita pode demorar (fallback entre provedores); 30s com
      // estado de espera visível, senão cai sempre para o resumo local.
      signal: AbortSignal.timeout(opcoes.timeoutMs ?? 30000),
    });
    if (!resposta.ok) return fallback;
    const validada = validarRespostaWorker(await resposta.json(), pergunta, resultados);
    return validada ?? fallback;
  } catch {
    return fallback;
  }
}
