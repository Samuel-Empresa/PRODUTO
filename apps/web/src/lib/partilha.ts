/**
 * Partilha pública da página de um negócio (captura/divulgação local):
 * o dono ou um cliente partilha o link do mini-site no WhatsApp ou
 * copia o link, para mais gente conhecer o negócio.
 *
 * Só entram dados públicos e simples — nome, categoria e bairro.
 * Nunca telefone/WhatsApp do negócio, NIF, alvará nem qualquer dado
 * pessoal: é a partilha da página, não do contacto.
 *
 * Lógica pura (texto, URL, link WhatsApp) separada da ligação ao DOM
 * (`ligarPartilha`, delegação de eventos como em lib/metricas.ts, para
 * funcionar também quando o detalhe é re-renderizado no cliente).
 */
import type { Negocio } from './tipos';

export interface DadosPartilha {
  nome: string;
  categoria?: string;
  bairro?: string;
  slug: string;
}

export interface Partilha {
  titulo: string;
  texto: string;
  url: string;
  linkWhatsApp: string;
}

/** Escolhe só os campos públicos seguros de um negócio. */
export function dadosPartilha(negocio: Negocio): DadosPartilha {
  return {
    nome: negocio.nome,
    categoria: negocio.categoria,
    bairro: negocio.bairro,
    slug: negocio.slug,
  };
}

function limpar(valor: string | undefined, maximo = 100): string {
  const texto = (valor ?? '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  return texto.length > maximo ? `${texto.slice(0, maximo - 1).trim()}…` : texto;
}

/**
 * Texto curto em português simples, sem o URL (quem partilha junta-o:
 * navigator.share recebe texto e url separados; o WhatsApp recebe os
 * dois juntos — ver linkWhatsAppPartilha).
 */
export function textoPartilha(dados: DadosPartilha): string {
  const nome = limpar(dados.nome) || 'Negócio local';
  const categoria = limpar(dados.categoria);
  const bairro = limpar(dados.bairro);
  const detalhe = categoria && bairro
    ? ` — ${categoria} no ${bairro}`
    : categoria
      ? ` — ${categoria}`
      : bairro
        ? `, no ${bairro}`
        : '';
  return `Vê este negócio em Luanda: ${nome}${detalhe}. ` +
    'Produtos, preços em kwanzas e contacto no WhatsApp aqui:';
}

/**
 * URL absoluta da página do negócio a partir de origin + base + slug,
 * sem duplicar barras (base pode vir '/', '/produto' ou 'produto/').
 * Sem origin devolve o caminho absoluto ('/negocio/<slug>/').
 */
export function urlNegocio(origin: string, base: string, slug: string): string {
  const origem = (origin ?? '').trim().replace(/\/+$/, '');
  const baseLimpa = (base ?? '/').trim().replace(/^\/+|\/+$/g, '');
  const slugLimpo = (slug ?? '').trim().replace(/^\/+|\/+$/g, '');
  const caminho = [
    baseLimpa,
    slugLimpo ? `negocio/${encodeURIComponent(slugLimpo)}` : '',
  ].filter(Boolean).join('/');
  return caminho ? `${origem}/${caminho}/` : `${origem}/`;
}

/**
 * Link de partilha do WhatsApp (sem número: quem partilha escolhe o
 * contacto/grupo). wa.me/?text= é a forma oficial de partilhar texto.
 */
export function linkWhatsAppPartilha(texto: string, url: string): string {
  const mensagem = url ? `${texto}\n${url}` : texto;
  return `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
}

/** Junta tudo: título, texto, URL absoluta e link WhatsApp prontos. */
export function montarPartilha(
  dados: DadosPartilha,
  origin: string,
  base: string,
): Partilha {
  const texto = textoPartilha(dados);
  const url = urlNegocio(origin, base, dados.slug);
  return {
    titulo: limpar(dados.nome) || 'Negócio local',
    texto,
    url,
    linkWhatsApp: linkWhatsAppPartilha(texto, url),
  };
}

type NavegadorPartilha = {
  share?: (dados: { title: string; text: string; url: string }) => Promise<void>;
};

/**
 * Tenta a partilha nativa do telemóvel (navigator.share).
 * 'cancelado' = a pessoa fechou a folha de partilha (não mostrar
 * opções por cima); 'indisponivel' = sem suporte ou erro, mostrar as
 * opções simples (WhatsApp / Copiar link).
 */
export async function tentarPartilhaNativa(
  partilha: Partilha,
  navegador: NavegadorPartilha | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
): Promise<'partilhado' | 'cancelado' | 'indisponivel'> {
  if (!navegador?.share) return 'indisponivel';
  try {
    await navegador.share({
      title: partilha.titulo,
      text: partilha.texto,
      url: partilha.url,
    });
    return 'partilhado';
  } catch (erro) {
    return (erro as { name?: string })?.name === 'AbortError'
      ? 'cancelado'
      : 'indisponivel';
  }
}

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Browsers antigos / sem permissão: textarea temporária.
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function partilhaDoBotao(botao: Element): Partilha {
  const dados: DadosPartilha = {
    nome: botao.getAttribute('data-nome') ?? '',
    categoria: botao.getAttribute('data-categoria') ?? undefined,
    bairro: botao.getAttribute('data-bairro') ?? undefined,
    slug: botao.getAttribute('data-slug') ?? '',
  };
  const base =
    (import.meta as unknown as { env?: Record<string, string | undefined> })
      .env?.BASE_URL ?? '/';
  return montarPartilha(dados, location.origin, base);
}

/**
 * Liga o botão "Partilhar" do detalhe do negócio: um listener delegado
 * no documento (como ligarMetricasWhatsApp) apanha o botão mesmo
 * quando o detalhe é re-renderizado no cliente. Com navigator.share
 * abre a folha nativa; sem ele mostra WhatsApp + Copiar link.
 */
export function ligarPartilha(raiz: Document = document): void {
  raiz.addEventListener('click', (evento) => {
    const alvo = evento.target as Element | null;

    const botaoCopiar = alvo?.closest?.('[data-partilha-copiar]');
    if (botaoCopiar) {
      const seccao = botaoCopiar.closest('.partilha');
      const botao = seccao?.querySelector('[data-partilha]');
      const estado = seccao?.querySelector('.partilha-estado');
      if (!botao) return;
      void copiarTexto(partilhaDoBotao(botao).url).then((ok) => {
        if (estado) {
          estado.textContent = ok
            ? 'Link copiado'
            : 'Não foi possível copiar o link.';
        }
        if (ok) {
          const rotulo = botaoCopiar.textContent;
          botaoCopiar.textContent = 'Link copiado';
          setTimeout(() => { botaoCopiar.textContent = rotulo; }, 2500);
        }
      });
      return;
    }

    const botao = alvo?.closest?.('[data-partilha]');
    if (!botao) return;
    const partilha = partilhaDoBotao(botao);
    void tentarPartilhaNativa(partilha).then((resultado) => {
      if (resultado !== 'indisponivel') return;
      const seccao = botao.closest('.partilha');
      const opcoes = seccao?.querySelector<HTMLElement>('.partilha-opcoes');
      if (!opcoes) return;
      // O href renderizado no build não conhece o domínio real da
      // pré-visualização; aqui fica com o URL absoluto certo.
      const whatsapp = opcoes.querySelector('[data-partilha-whatsapp]');
      whatsapp?.setAttribute('href', partilha.linkWhatsApp);
      const mostrar = opcoes.hidden;
      opcoes.hidden = !mostrar;
      botao.setAttribute('aria-expanded', String(mostrar));
    });
  });
}
