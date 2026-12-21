import MiniSearch from 'minisearch';
import type { Negocio, Produto } from './tipos';

/**
 * Busca local do MVP: MiniSearch (texto) + extração simples de intenção.
 * Sem IA nem rede: percebe preço máximo ("arroz 750Kz", "até 1.000"),
 * "mais barato" (ordena por preço) e "perto de mim" (ordena por distância,
 * se o utilizador der a localização). A busca híbrida com embeddings/IA
 * fica para a fase seguinte (Worker + Upstash).
 */

export interface Intencao {
  textoOriginal: string;
  /** termos que vão para o MiniSearch, já limpos */
  termos: string;
  precoMaxKz: number | null;
  maisBarato: boolean;
  pertoDeMim: boolean;
}

export interface Resultado {
  negocio: Negocio;
  produto: Produto;
  distanciaKm: number | null;
}

export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const PALAVRAS_VAZIAS = new Set([
  'quero', 'queria', 'procuro', 'procurar', 'busco', 'buscar', 'pesquisa',
  'pesquisar', 'onde', 'qual', 'quais', 'que', 'vende', 'vendem', 'tem',
  'ha', 'loja', 'lojas', 'negocio', 'negocios', 'perto', 'mim', 'proximo',
  'proxima', 'perto', 'mais', 'barato', 'barata', 'baratos', 'economico',
  'economica', 'semelhante', 'similar', 'parecido', 'parecida', 'com',
  'para', 'por', 'de', 'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as',
  'um', 'uma', 'uns', 'umas', 'e', 'em', 'no', 'na', 'ao', 'aos', 'ate', 'maximo',
  'kz', 'kwanza', 'kwanzas', 'preco', 'valor', 'custa', 'custam', 'meu',
  'minha', 'aqui', 'agora', 'favor', 'ola', 'bom', 'dia',
]);

const SINONIMOS: Record<string, string> = {
  celular: 'telemovel',
  telefone: 'telemovel',
  smartphone: 'telemovel',
  tenis: 'sapatilhas',
  barbeiro: 'barbearia',
  salao: 'barbearia',
};

export function extrairIntencao(consulta: string): Intencao {
  const original = consulta.trim();
  const norm = normalizar(original);

  const maisBarato = /\bmais\s+barat[oa]s?\b|\bbarat[oa]s?\b|\beconomic[oa]\b/.test(norm);
  const pertoDeMim =
    /\bperto\s+de\s+mim\b|\bperto\b|\bproxim[oa]s?\b|\baqui\s+perto\b/.test(norm);

  // Preço máximo: "750kz", "750 kz", "até 1.000", "máximo 5000 kwanzas",
  // ou um número solto junto ao produto ("arroz 750").
  let precoMaxKz: number | null = null;
  const comMoeda = norm.match(
    /(\d[\d.\s]*\d|\d)\s*(?:kz|kwanzas?)\b/,
  );
  const comAte = norm.match(
    /\b(?:ate|maximo|abaixo\s+de|menos\s+de)\s+(\d[\d.\s]*\d|\d)/,
  );
  const numeroSolto = norm.match(/\b(\d{2,}(?:\.\d{3})*)\b/);
  const bruto = comMoeda?.[1] ?? comAte?.[1] ?? numeroSolto?.[1];
  if (bruto) {
    const valor = Number(bruto.replace(/[.\s]/g, ''));
    // Evita confundir modelos (S20 -> 20) com preço: só aceita número solto
    // se for >= 50 ou vier com moeda/"até".
    if (valor > 0 && (comMoeda || comAte || valor >= 50)) precoMaxKz = valor;
  }

  const termos = norm
    // Remove só o preço ("750kz", "até 1.000", número solto), preservando
    // modelos como S20/A54 que misturam letras e dígitos.
    .replace(/\b(?:ate|maximo|abaixo\s+de|menos\s+de)\s+\d[\d.\s]*\d?\b/g, ' ')
    .replace(/\b\d[\d.\s]*\s*(?:kz|kwanzas?)\b/g, ' ')
    .replace(/\b\d[\d.]*\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !PALAVRAS_VAZIAS.has(t))
    .map((t) => SINONIMOS[t] ?? t)
    .join(' ')
    .trim();

  return { textoOriginal: original, termos, precoMaxKz, maisBarato, pertoDeMim };
}

interface Doc {
  id: string;
  produtoNome: string;
  negocioNome: string;
  categoria: string;
  bairro: string;
  tags: string;
  descricao: string;
  negocio: Negocio;
  produto: Produto;
}

export class Buscador {
  private mini: MiniSearch<Doc>;
  private docs: Doc[];

  constructor(negocios: Negocio[]) {
    this.docs = negocios.flatMap((negocio) =>
      negocio.produtos.map((produto) => ({
        id: `${negocio.id}::${produto.id}`,
        produtoNome: normalizar(produto.nome),
        negocioNome: normalizar(negocio.nome),
        categoria: normalizar(negocio.categoria),
        bairro: normalizar([negocio.bairro, negocio.municipio].filter(Boolean).join(' ')),
        // Só tags do produto: tags do negócio fariam todos os produtos
        // dele aparecerem (ex.: massa numa busca por arroz).
        tags: normalizar(produto.tags.join(' ')),
        descricao: normalizar(produto.descricao ?? ''),
        negocio,
        produto,
      })),
    );
    this.mini = new MiniSearch<Doc>({
      fields: ['produtoNome', 'negocioNome', 'categoria', 'bairro', 'tags', 'descricao'],
      storeFields: ['negocio', 'produto'],
      searchOptions: {
        boost: { produtoNome: 4, tags: 3, negocioNome: 2, categoria: 2 },
        // Prefixo/fuzzy só em palavras com tamanho suficiente, para
        // "pão" não apanhar "padaria"/"pó".
        prefix: (termo) => termo.length >= 4,
        fuzzy: (termo) => (termo.length >= 5 ? 0.2 : false),
        combineWith: 'AND',
      },
    });
    this.mini.addAll(this.docs);
  }

  buscar(
    intencao: Intencao,
    posicao?: { latitude: number; longitude: number } | null,
  ): { resultados: Resultado[]; relaxouPreco: boolean } {
    let candidatos: Doc[];
    if (!intencao.termos) {
      candidatos = [...this.docs];
    } else {
      const achados = this.mini.search(intencao.termos);
      // Se AND não encontrar nada, tenta OR para não devolver vazio à toa.
      const lista = achados.length
        ? achados
        : this.mini.search(intencao.termos, { combineWith: 'OR' });
      const porId = new Map(this.docs.map((d) => [d.id, d]));
      candidatos = lista
        .map((r) => porId.get(r.id as string))
        .filter((d): d is Doc => Boolean(d));
    }

    // Quem procura um telemóvel para comprar não quer a reparação de ecrã
    // no topo do "mais barato" — só aparece se pedir reparação/ecrã.
    if (
      /\btelemovel\b/.test(intencao.termos) &&
      !/\b(reparacao|ecra|conserto|arranjar)\b/.test(intencao.termos)
    ) {
      candidatos = candidatos.filter(
        (d) => !/\b(reparacao|troca de ecra|conserto)\b/.test(normalizar(d.produto.nome)),
      );
    }

    let relaxouPreco = false;
    if (intencao.precoMaxKz !== null) {
      const dentro = candidatos.filter(
        (d) => d.produto.precoKz !== null && d.produto.precoKz <= intencao.precoMaxKz!,
      );
      if (dentro.length) {
        candidatos = dentro;
      } else if (candidatos.length) {
        // Nada dentro do orçamento: mostra os mais próximos do preço pedido.
        relaxouPreco = true;
        candidatos = [...candidatos].sort(
          (a, b) => (a.produto.precoKz ?? Infinity) - (b.produto.precoKz ?? Infinity),
        );
      }
    }

    const resultados: Resultado[] = candidatos.map((d) => ({
      negocio: d.negocio,
      produto: d.produto,
      distanciaKm:
        posicao && d.negocio.latitude != null && d.negocio.longitude != null
          ? distanciaKm(posicao, {
              latitude: d.negocio.latitude,
              longitude: d.negocio.longitude,
            })
          : null,
    }));

    if (intencao.pertoDeMim && posicao) {
      resultados.sort(
        (a, b) => (a.distanciaKm ?? Infinity) - (b.distanciaKm ?? Infinity),
      );
    } else if (intencao.maisBarato || relaxouPreco) {
      resultados.sort(
        (a, b) => (a.produto.precoKz ?? Infinity) - (b.produto.precoKz ?? Infinity),
      );
    }

    return { resultados: resultados.slice(0, 24), relaxouPreco };
  }
}

export function distanciaKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const R = 6371;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatarDistancia(km: number | null): string | null {
  if (km === null) return null;
  if (km < 1) return `${Math.round(km * 1000)} m de ti`;
  return `${km.toFixed(1).replace('.', ',')} km de ti`;
}
