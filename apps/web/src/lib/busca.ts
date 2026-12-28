import MiniSearch from 'minisearch';
import type { Negocio, Produto } from './tipos';
import {
  canonicalizarTermo,
  expandirTermos,
  extrairIntencaoPacote,
} from './pacote-busca.ts';
import { estaEsgotado, esgotadosParaOFim } from './disponibilidade.ts';

/**
 * Busca local do MVP: MiniSearch (texto) + intenção do pacote partilhado
 * packages/busca (a mesma do Worker, testada em Node): preço em dígitos
 * ou por extenso (voz), "mais barato", "perto de mim", bairro, stock,
 * semelhante a um modelo e sinónimos PT-AO (fone/celular→telemóvel,
 * cantina→mercearia, kilo→kg, candongueiro→táxi). Sem IA nem rede aqui;
 * a busca híbrida com embeddings/IA é o Worker + Upstash.
 */

export interface Intencao {
  textoOriginal: string;
  /** termos que vão para o MiniSearch, já limpos e canónicos */
  termos: string;
  precoMaxKz: number | null;
  precoMinKz: number | null;
  maisBarato: boolean;
  pertoDeMim: boolean;
  comStock: boolean;
  bairro: string | null;
  semelhanteA: string | null;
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

export function extrairIntencao(consulta: string): Intencao {
  const original = consulta.trim();
  const norm = normalizar(original);
  const pacote = extrairIntencaoPacote(original);

  // Termos canónicos PT-AO: fone/celular -> telemovel, kilo -> kg,
  // candongueiro -> taxi. O índice também guarda os sinónimos de cada
  // produto, por isso "cantina" encontra a mercearia e vice-versa.
  const termosCanonicos = pacote.termos.map((t) => canonicalizarTermo(t));
  if (pacote.bairro) {
    // O bairro entra na procura (campo bairro do índice): "barbearia em
    // Viana" só mostra Viana; sem resultados lá, o OR de recurso alarga.
    for (const parte of normalizar(pacote.bairro).split(/\s+/)) {
      if (parte.length >= 3 && !termosCanonicos.includes(parte)) {
        termosCanonicos.push(parte);
      }
    }
  }
  const termos = [...new Set(termosCanonicos)].join(' ');

  return {
    textoOriginal: original,
    termos,
    // Preço de referência ("arroz a 750Kz") filtra com relaxamento: se
    // nada estiver dentro, mostramos os preços mais próximos.
    precoMaxKz: pacote.precoMaxKz ?? pacote.precoAlvoKz,
    precoMinKz: pacote.precoMinKz,
    maisBarato:
      pacote.querMaisBarato || /\bbarat[oa]s?\b|\beconomic[oa]\b/.test(norm),
    pertoDeMim: pacote.querPerto || /\bperto\b|\bproxim[oa]s?\b/.test(norm),
    comStock: pacote.comStock,
    bairro: pacote.bairro,
    semelhanteA: pacote.querSemelhante ? pacote.referencia : null,
  };
}

interface Doc {
  id: string;
  produtoNome: string;
  negocioNome: string;
  categoria: string;
  bairro: string;
  tags: string;
  sinonimos: string;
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
        // Sinónimos PT-AO do produto/categoria, para "fone" encontrar
        // telemóvel e "cantina" encontrar mercearia. Nome do negócio fica
        // fora: "Roupa e Calçado" faria a t-shirt aparecer em "ténis".
        // Só a primeira palavra do nome (o tipo: Mercearia/Cantina/
        // Barbearia/Padaria) entra, para "cantina" achar a mercearia.
        sinonimos: expandirTermos(
          normalizar(
            `${produto.nome} ${produto.tags.join(' ')} ${negocio.categoria} ${negocio.nome.split(/\s+/)[0] ?? ''}`,
          )
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 2),
        ).join(' '),
        descricao: normalizar(produto.descricao ?? ''),
        negocio,
        produto,
      })),
    );
    this.mini = new MiniSearch<Doc>({
      fields: ['produtoNome', 'negocioNome', 'categoria', 'bairro', 'tags', 'sinonimos', 'descricao'],
      storeFields: ['negocio', 'produto'],
      searchOptions: {
        boost: { produtoNome: 4, tags: 3, negocioNome: 2, categoria: 2, sinonimos: 1 },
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
      // Idem acessórios: "fone mais barato" não é uma capa de 3.500 Kz.
      if (!/\b(capa|pelicula|acessorio|carregador|bateria)\b/.test(intencao.termos)) {
        candidatos = candidatos.filter(
          (d) =>
            !/\b(capa|pelicula|acessorio)\b/.test(
              normalizar(`${d.produto.nome} ${d.produto.tags.join(' ')}`),
            ),
        );
      }
    }

    // "com stock"/"disponível agora": fora os esgotados conhecidos.
    // Sem stock registado fica — não se exclui por falta de dado.
    if (intencao.comStock) {
      const comStock = candidatos.filter((d) => !estaEsgotado(d.produto));
      if (comStock.length) candidatos = comStock;
    }

    let relaxouPreco = false;
    if (intencao.precoMinKz !== null) {
      const acima = candidatos.filter(
        (d) => d.produto.precoKz !== null && d.produto.precoKz >= intencao.precoMinKz!,
      );
      if (acima.length) candidatos = acima;
    }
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

    return { resultados: esgotadosParaOFim(resultados).slice(0, 24), relaxouPreco };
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
