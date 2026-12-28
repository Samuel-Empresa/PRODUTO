/**
 * "Guardar" negócio (marcador no canto do cartão, como nos cartões de
 * receitas do Discover): fica só neste telemóvel (localStorage), sem
 * conta, sem servidor, sem identificar ninguém. Guarda só o slug.
 *
 * Lógica pura (parse/alternar) separada da ligação ao DOM por
 * delegação (padrão de partilha/métricas): funciona em cartões
 * re-renderizados pela busca sem religar nada.
 */

export const CHAVE_GUARDADOS = 'produto:guardados';
const MAX_GUARDADOS = 200;

/** Parse defensivo: lixo no localStorage nunca parte a página. */
export function analisarGuardados(bruto: string | null): string[] {
  if (!bruto) return [];
  try {
    const dados: unknown = JSON.parse(bruto);
    if (!Array.isArray(dados)) return [];
    return [...new Set(
      dados.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim()),
    )].slice(0, MAX_GUARDADOS);
  } catch {
    return [];
  }
}

/** Alterna um slug; devolve a lista nova (não mexe na original). */
export function alternarGuardado(lista: string[], slug: string): string[] {
  const limpo = slug.trim();
  if (!limpo) return [...lista];
  return lista.includes(limpo)
    ? lista.filter((s) => s !== limpo)
    : [...lista, limpo].slice(-MAX_GUARDADOS);
}

type Armazenamento = Pick<Storage, 'getItem' | 'setItem'>;

function armazenamento(): Armazenamento | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // modo privado / storage bloqueado: guardar só não persiste
  }
}

export function lerGuardados(store: Armazenamento | null = armazenamento()): string[] {
  try {
    return analisarGuardados(store?.getItem(CHAVE_GUARDADOS) ?? null);
  } catch {
    return [];
  }
}

function sincronizarBotoes(raiz: ParentNode, guardados: string[]): void {
  for (const btn of raiz.querySelectorAll<HTMLElement>('[data-guardar]')) {
    const guardado = guardados.includes(btn.getAttribute('data-guardar') ?? '');
    const pressionado = String(guardado);
    if (btn.getAttribute('aria-pressed') !== pressionado) {
      btn.setAttribute('aria-pressed', pressionado);
    }
    btn.classList.toggle('guardado', guardado);
    const rotulo = btn.querySelector('[data-guardar-rotulo]');
    const texto = guardado ? 'Guardado' : 'Guardar';
    if (rotulo && rotulo.textContent !== texto) rotulo.textContent = texto;
  }
}

export const EVENTO_GUARDADOS = 'produto:guardados-mudou';

/** Remove um guardado (lista Guardados do avatar) e avisa os botões. */
export function removerGuardado(slug: string): string[] {
  const lista = lerGuardados().filter((s) => s !== slug.trim());
  try {
    armazenamento()?.setItem(CHAVE_GUARDADOS, JSON.stringify(lista));
  } catch { /* sem persistência */ }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_GUARDADOS));
  }
  return lista;
}

/** Liga os botões "Guardar" da página (delegação + observer). */
export function ligarGuardar(raiz: Document = document): void {
  let guardados = lerGuardados();
  sincronizarBotoes(raiz, guardados);
  if (typeof window !== 'undefined') {
    window.addEventListener(EVENTO_GUARDADOS, () => {
      guardados = lerGuardados();
      sincronizarBotoes(raiz, guardados);
    });
  }
  raiz.addEventListener('click', (evento) => {
    const alvo = (evento.target as Element | null)?.closest?.('[data-guardar]');
    if (!alvo) return;
    guardados = alternarGuardado(guardados, alvo.getAttribute('data-guardar') ?? '');
    try {
      armazenamento()?.setItem(CHAVE_GUARDADOS, JSON.stringify(guardados));
    } catch { /* sem persistência, o estado visual continua nesta visita */ }
    sincronizarBotoes(raiz, guardados);
  });
  if (typeof MutationObserver !== 'undefined' && raiz.body) {
    let agendado = false;
    const observador = new MutationObserver(() => {
      if (agendado) return;
      agendado = true;
      queueMicrotask(() => {
        agendado = false;
        sincronizarBotoes(raiz, guardados);
      });
    });
    observador.observe(raiz.body, { childList: true, subtree: true });
  }
}
