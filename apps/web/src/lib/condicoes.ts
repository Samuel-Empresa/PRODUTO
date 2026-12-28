/**
 * Condições públicas do negócio: entrega, garantia e promoção.
 *
 * O dono preenche estes campos na área do dono (packages/dono grava
 * `condicoes_entrega`, `condicoes_garantia`, `promocao` e
 * `promocao_ate` em `businesses`), mas a página pública ignorava-os:
 * `mapearNegocio` não os lia e o detalhe nunca os mostrava. Aqui fica
 * a lógica pura da promoção (ativa/expirada e prazo legível); entrega
 * e garantia são texto simples mostrado tal como o dono escreveu.
 *
 * A promoção pode ter prazo (`promocao_ate`). Como o site é estático,
 * o build pode ficar velho: o elemento vai com `data-promocao-ate` e
 * o cliente esconde-o se o prazo já passou à hora da visita
 * (`ligarPromocoes`, ligado no Base, como os selos de horário).
 * Sem prazo válido, a promoção mostra-se sem data — não se inventa.
 */

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Prazo da promoção como instante, ou null se não houver/ilegível. */
export function prazoPromocao(promocaoAte: string | null | undefined): Date | null {
  if (!promocaoAte || typeof promocaoAte !== 'string') return null;
  const d = new Date(promocaoAte);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * A promoção está a valer agora? Sem texto não há promoção; com prazo
 * válido, só até esse instante; prazo ilegível conta como sem prazo
 * (mostra-se o texto do dono, sem data).
 */
export function promocaoAtiva(
  promocao: string | null | undefined,
  promocaoAte: string | null | undefined,
  agora: Date = new Date(),
): boolean {
  if (!promocao || !promocao.trim()) return false;
  const prazo = prazoPromocao(promocaoAte);
  return prazo === null || agora.getTime() <= prazo.getTime();
}

/** "até 31 de dezembro" (dia de Luanda, UTC+1), ou null sem prazo. */
export function textoPrazoPromocao(
  promocaoAte: string | null | undefined,
): string | null {
  const prazo = prazoPromocao(promocaoAte);
  if (!prazo) return null;
  const luanda = new Date(prazo.getTime() + 60 * 60 * 1000);
  return `até ${luanda.getUTCDate()} de ${MESES[luanda.getUTCMonth()]}`;
}

/**
 * Esconde no cliente as promoções cujo prazo já passou (o build
 * estático pode ter sido feito antes de expirar). Elementos sem
 * `data-promocao-ate` válido ficam como estão.
 */
export function esconderPromocoesExpiradas(
  raiz: { querySelectorAll: (s: string) => Iterable<unknown> },
  agora: Date = new Date(),
): void {
  for (const el of raiz.querySelectorAll('[data-promocao-ate]')) {
    const e = el as {
      dataset?: Record<string, string | undefined>;
      hidden?: boolean;
      remove?: () => void;
    };
    const prazo = prazoPromocao(e.dataset?.promocaoAte);
    if (prazo !== null && agora.getTime() > prazo.getTime()) {
      if (typeof e.remove === 'function') e.remove();
      else e.hidden = true;
    }
  }
}

export function ligarPromocoes(raiz: Document = document): void {
  esconderPromocoesExpiradas(raiz);
  if (typeof MutationObserver !== 'undefined' && raiz.body) {
    let agendado = false;
    const observador = new MutationObserver(() => {
      if (agendado) return;
      agendado = true;
      queueMicrotask(() => {
        agendado = false;
        esconderPromocoesExpiradas(raiz);
      });
    });
    observador.observe(raiz.body, { childList: true, subtree: true });
  }
}
