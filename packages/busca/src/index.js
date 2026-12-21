// @produto/busca — lógica pura da busca conversacional (sem dependências).
//
// Corre igual no browser (Astro/Minisearch), no Cloudflare Worker e em Node
// (testes). Nada aqui faz rede, lê env ou guarda estado: mesmas entradas,
// mesmas saídas.
//
// Responsabilidades:
//   1. extrairIntencao(pergunta)  — preço máximo/alvo em KZ, "perto de mim",
//      "mais barato", quantidade/unidade e termos do produto, a partir de
//      português informal de Luanda ("loja perto de mim que vende arroz a
//      750KZ", "celular semelhante ao S20 mais barato", "2 sacos até 15 mil").
//   2. classificarResultados(candidatos, intencao, opcoes) — ranking
//      explicável por preço, distância, stock, relevância e correspondência
//      de termos, com motivos em português por resultado.
//   3. resumoLocal(...) — resumo determinístico sem IA (fallback quando
//      nenhum provedor responde ou não há chave configurada).

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

/** Minúsculas, sem acentos, espaços normalizados. Base de todas as regex. */
export function normalizarTexto(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "do", "da", "dos",
  "das", "em", "no", "na", "nos", "nas", "por", "para", "pra", "com", "sem",
  "que", "qual", "quais", "onde", "quem", "como", "quando", "e", "ou", "se",
  "me", "mim", "eu", "quero", "queria", "preciso", "procuro", "busco",
  "encontrar", "encontra", "acha", "achar", "tem", "ha", "existe", "vende",
  "vendem", "vender", "compra", "comprar", "loja", "lojas", "negocio",
  "negocios", "mercado", "perto", "proximo", "proxima", "proximos",
  "proximas", "aqui", "ai", "ali", "mais", "menos", "muito", "bem", "bom",
  "boa", "barato", "barata", "baratos", "caro", "cara", "preco", "precos",
  "kz", "kwanza", "kwanzas", "ate", "maximo", "minimo", "entre", "semelhante",
  "parecido", "parecida", "tipo", "favor", "podes", "pode", "mostra",
  "mostrar", "diz", "saber", "algum", "alguma", "alguns", "algumas", "este",
  "esta", "esse", "essa", "isso", "isto", "ao", "aos", "ser", "estar",
  "disponivel", "stock", "mil", "milhao", "milhoes", "estoque", "raio", "distancia", "km", "quilometros",
]);

// ---------------------------------------------------------------------------
// Números em português
// ---------------------------------------------------------------------------

/**
 * Converte um número escrito à portuguesa para Number.
 * "750" -> 750 | "1.500" -> 1500 | "1 500" -> 1500 | "1,5" -> 1.5 |
 * "15 mil" -> 15000 | "2 milhoes" -> 2000000 | "1,5 mil" -> 1500.
 * Devolve null se não for número.
 */
export function parseNumeroPT(bruto) {
  if (typeof bruto === "number") return Number.isFinite(bruto) ? bruto : null;
  if (typeof bruto !== "string") return null;
  let s = normalizarTexto(bruto).replace(/kz|kwanzas?/g, "").trim();
  if (!s) return null;

  let multiplicador = 1;
  const mMult = s.match(/\s*(milhoes|milhao|mil)\b/);
  if (mMult) {
    multiplicador = mMult[1].startsWith("milh") ? 1_000_000 : 1_000;
    s = s.replace(mMult[0], "").trim();
  }
  // Separador de milhares com ponto ou espaço: 1.500 / 1 500 / 12.500.000
  if (/^\d{1,3}([.\s]\d{3})+([.,]\d+)?$/.test(s)) {
    s = s.replace(/[.\s](?=\d{3}\b)/g, "").replace(",", ".");
  } else {
    s = s.replace(/\s/g, "").replace(",", ".");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * multiplicador;
  return Number.isFinite(n) ? n : null;
}

// Um valor monetário/numérico dentro da frase: "750", "1.500", "15 mil".
const NUM = String.raw`\d{1,3}(?:[.\s]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?`;
const VALOR = String.raw`(?:${NUM})(?:\s*(?:milhoes|milhao|mil))?`;
const MOEDA = String.raw`(?:kz|kwanzas?)?`;

function primeiroValor(texto, regex) {
  const m = texto.match(regex);
  return m ? parseNumeroPT(m[1]) : null;
}

// ---------------------------------------------------------------------------
// Extração de intenção
// ---------------------------------------------------------------------------

const UNIDADES = [
  "kg", "g", "gramas", "litros", "litro", "l", "ml", "sacos", "saco",
  "pacotes", "pacote", "caixas", "caixa", "unidades", "unidade", "duzias",
  "duzia", "garrafas", "garrafa", "latas", "lata", "pecas", "peca",
];

/**
 * Extrai a intenção de uma pergunta em português.
 * @returns {{
 *   textoOriginal: string, termos: string[],
 *   precoMaxKz: number|null, precoMinKz: number|null, precoAlvoKz: number|null,
 *   querMaisBarato: boolean, querPerto: boolean, distanciaMaxKm: number|null,
 *   quantidade: number|null, unidade: string|null, comStock: boolean,
 *   ordenacao: "preco"|"distancia"|"relevancia"
 * }}
 * precoMaxKz é um teto dito explicitamente ("até 750KZ") e filtra.
 * precoAlvoKz é um preço de referência ("arroz a 750KZ") e só orienta o
 * ranking — um resultado a 780KZ perto continua a poder aparecer.
 */
export function extrairIntencao(pergunta) {
  const original = String(pergunta ?? "").trim();
  const t = normalizarTexto(original);

  // --- preço ---
  let precoMinKz = null;
  let precoMaxKz = null;
  let precoAlvoKz = null;

  const entre = t.match(
    new RegExp(String.raw`entre\s+(${VALOR})\s*${MOEDA}\s+e\s+(${VALOR})\s*${MOEDA}`),
  );
  if (entre) {
    precoMinKz = parseNumeroPT(entre[1]);
    precoMaxKz = parseNumeroPT(entre[2]);
  }
  if (precoMaxKz == null) {
    precoMaxKz = primeiroValor(
      t,
      new RegExp(
        String.raw`(?:ate|no maximo|maximo(?: de)?|menos de|abaixo de|nao (?:passa|passar|ultrapassa) de|por menos de)\s+(${VALOR})\s*${MOEDA}`,
      ),
    );
  }
  if (precoMinKz == null) {
    precoMinKz = primeiroValor(
      t,
      new RegExp(String.raw`(?:a partir de|acima de|mais de|minimo(?: de)?)\s+(${VALOR})\s*${MOEDA}`),
    );
  }
  if (precoMaxKz == null && precoMinKz == null) {
    // Preço solto com moeda explícita: "arroz a 750KZ", "750 kwanzas".
    precoAlvoKz = primeiroValor(t, new RegExp(String.raw`(${VALOR})\s*(?:kz|kwanzas?)\b`));
  }

  // --- preferências ---
  const querMaisBarato =
    /\b(mais barato|mais barata|menor preco|preco mais baixo|mais economico|mais economica|baratinho)\b/.test(t);
  const querPerto =
    /\b(perto de mim|perto daqui|aqui perto|mais perto|mais proximo|mais proxima|nas proximidades|perto|proximo de mim|proxima de mim)\b/.test(t);
  const comStock = /\b(com stock|em stock|disponivel|tem stock|pronta entrega)\b/.test(t);

  const distanciaMaxKm = primeiroValor(
    t,
    new RegExp(
      String.raw`(?:num raio de|raio de|ate|dentro de|menos de|maximo de)\s+(${NUM})\s*(?:km|quilometros?)\b`,
    ),
  );

  // --- quantidade ---
  let quantidade = null;
  let unidade = null;
  const mQtd = t.match(new RegExp(String.raw`\b(${NUM})\s*(${UNIDADES.join("|")})\b`));
  if (mQtd) {
    quantidade = parseNumeroPT(mQtd[1]);
    unidade = mQtd[2];
  } else {
    // "quero 2", "preciso de 3" — número sem moeda/unidade logo após o verbo.
    quantidade = primeiroValor(
      t,
      new RegExp(String.raw`\b(?:quero|preciso de|procuro|comprar)\s+(${NUM})\b(?!\s*(?:kz|kwanzas?|km))`),
    );
  }

  // --- termos do produto ---
  const termos = t
    .replace(new RegExp(String.raw`\b(?:${VALOR})\s*(?:kz|kwanzas?|km|quilometros?)\b`, "g"), " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((p) => p.length >= 2 && !STOPWORDS.has(p) && !UNIDADES.includes(p) && !/^\d+$/.test(p))
    .filter((p, i, arr) => arr.indexOf(p) === i);

  const ordenacao = querMaisBarato ? "preco" : querPerto ? "distancia" : "relevancia";

  return {
    textoOriginal: original,
    termos,
    precoMaxKz,
    precoMinKz,
    precoAlvoKz,
    querMaisBarato,
    querPerto,
    distanciaMaxKm,
    quantidade,
    unidade,
    comStock,
    ordenacao,
  };
}

// ---------------------------------------------------------------------------
// Distância
// ---------------------------------------------------------------------------

/** Distância em km entre dois pontos {lat,lng} (haversine). Null se inválido. */
export function distanciaKm(a, b) {
  const ok = (p) =>
    p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  if (!ok(a) || !ok(b)) return null;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

function numeroOuNull(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) return parseNumeroPT(v);
  return null;
}

/** Normaliza os campos flexíveis de um candidato (Supabase/Minisearch/Upstash). */
export function normalizarCandidato(c) {
  if (!c || typeof c !== "object") return null;
  const meta = c.metadata && typeof c.metadata === "object" ? c.metadata : {};
  const fonte = { ...meta, ...c };
  const lat = numeroOuNull(fonte.lat ?? fonte.latitude);
  const lng = numeroOuNull(fonte.lng ?? fonte.lon ?? fonte.longitude);
  return {
    id: fonte.id != null ? String(fonte.id) : null,
    nome: String(fonte.nome ?? fonte.name ?? fonte.titulo ?? fonte.produto ?? "").trim(),
    negocio: String(
      fonte.negocio ?? fonte.business_name ?? fonte.loja ?? fonte.business ?? "",
    ).trim(),
    categoria: String(fonte.categoria ?? fonte.category ?? "").trim(),
    precoKz: numeroOuNull(fonte.preco_kz ?? fonte.precoKz ?? fonte.preco ?? fonte.price_kz ?? fonte.price),
    distanciaKm: numeroOuNull(fonte.distancia_km ?? fonte.distanciaKm ?? fonte.distancia),
    stock: numeroOuNull(
      fonte.stock ?? fonte.unidades_disponiveis ?? fonte.units_available ?? fonte.quantidade_stock,
    ),
    relevancia: numeroOuNull(fonte.relevancia ?? fonte.score ?? fonte.similaridade),
    lat,
    lng,
  };
}

export function formatarKz(valor) {
  if (!Number.isFinite(valor)) return null;
  const inteiro = Math.round(valor);
  return `${String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} KZ`;
}

/**
 * Classifica candidatos para uma intenção. Devolve nova lista ordenada
 * (melhor primeiro), cada item com `pontuacao` 0–100 e `motivos` em PT.
 *
 * Filtros duros (só quando o utilizador os disse): precoMaxKz e
 * distanciaMaxKm excluem quem os viola com valor conhecido. Sem stock não
 * exclui por defeito — penaliza e fica no fim — porque em Luanda "sem stock
 * registado" muitas vezes é só falta de atualização; `excluirSemStock`
 * muda isso. Preço/distância desconhecidos pontuam a meio, nunca no topo.
 */
export function classificarResultados(candidatos, intencao, opcoes = {}) {
  const {
    localizacao = null,
    limite = 20,
    excluirSemStock = false,
  } = opcoes;
  const inten = intencao ?? extrairIntencao("");

  const itens = (Array.isArray(candidatos) ? candidatos : [])
    .map(normalizarCandidato)
    .filter(Boolean)
    .map((c) => {
      if (c.distanciaKm == null && localizacao && c.lat != null && c.lng != null) {
        c.distanciaKm = distanciaKm(localizacao, { lat: c.lat, lng: c.lng });
      }
      return c;
    })
    .filter((c) => {
      if (inten.precoMaxKz != null && c.precoKz != null && c.precoKz > inten.precoMaxKz) return false;
      if (inten.precoMinKz != null && c.precoKz != null && c.precoKz < inten.precoMinKz) return false;
      if (inten.distanciaMaxKm != null && c.distanciaKm != null && c.distanciaKm > inten.distanciaMaxKm) return false;
      if (excluirSemStock && c.stock != null && c.stock <= 0) return false;
      if (inten.comStock && c.stock != null && c.stock <= 0) return false;
      return true;
    });

  if (itens.length === 0) return [];

  const precos = itens.map((c) => c.precoKz).filter((v) => v != null);
  const distancias = itens.map((c) => c.distanciaKm).filter((v) => v != null);
  const precoMin = precos.length ? Math.min(...precos) : null;
  const precoMax = precos.length ? Math.max(...precos) : null;
  const distMin = distancias.length ? Math.min(...distancias) : null;
  const distMax = distancias.length ? Math.max(...distancias) : null;
  const relMax = Math.max(0, ...itens.map((c) => c.relevancia ?? 0));
  const precosComStock = itens
    .filter((c) => c.stock == null || c.stock > 0)
    .map((c) => c.precoKz)
    .filter((v) => v != null);
  const precoMinComStock = precosComStock.length ? Math.min(...precosComStock) : null;

  // Pesos adaptam-se ao que a pessoa pediu.
  const pesos = {
    preco: inten.querMaisBarato ? 45 : inten.precoAlvoKz != null || inten.precoMaxKz != null ? 30 : 20,
    distancia: inten.querPerto ? 40 : 15,
    stock: 15,
    relevancia: 15,
    termos: 15,
  };
  const pesoTotal = Object.values(pesos).reduce((a, b) => a + b, 0);

  const pontuados = itens.map((c) => {
    const motivos = [];

    // Preço: mais barato pontua mais; com preço-alvo, mais perto do alvo.
    let notaPreco = 0.5;
    if (c.precoKz != null) {
      if (inten.precoAlvoKz != null && !inten.querMaisBarato) {
        const desvio = Math.abs(c.precoKz - inten.precoAlvoKz) / Math.max(inten.precoAlvoKz, 1);
        notaPreco = Math.max(0, 1 - desvio);
        if (desvio <= 0.1) motivos.push(`perto dos ${formatarKz(inten.precoAlvoKz)} que pediste`);
      } else if (precoMax > precoMin) {
        notaPreco = 1 - (c.precoKz - precoMin) / (precoMax - precoMin);
      } else {
        notaPreco = 1;
      }
      if (c.precoKz === precoMinComStock && itens.length > 1 && (c.stock == null || c.stock > 0)) {
        motivos.push(precoMinComStock === precoMin ? "o mais barato" : "o mais barato com stock");
      }
      if (inten.precoMaxKz != null) motivos.push(`dentro dos ${formatarKz(inten.precoMaxKz)}`);
    }

    // Distância: mais perto pontua mais (escala log: 0–2 km pesa mais que 20–22).
    let notaDistancia = 0.5;
    if (c.distanciaKm != null) {
      if (distMax > distMin) {
        const escala = (d) => Math.log1p(d);
        notaDistancia = 1 - (escala(c.distanciaKm) - escala(distMin)) / (escala(distMax) - escala(distMin));
      } else {
        notaDistancia = 1;
      }
      if (c.distanciaKm === distMin && itens.length > 1) motivos.push("o mais perto de ti");
      motivos.push(
        c.distanciaKm < 1
          ? `a ${Math.round(c.distanciaKm * 1000)} m de ti`
          : `a ${c.distanciaKm.toFixed(1).replace(".", ",")} km de ti`,
      );
    }

    // Stock: ter o suficiente para a quantidade pedida é o que importa.
    let notaStock = 0.5;
    if (c.stock != null) {
      if (c.stock <= 0) {
        notaStock = 0;
        motivos.push("sem stock registado");
      } else if (inten.quantidade != null && c.stock < inten.quantidade) {
        notaStock = 0.3;
        motivos.push(`só tem ${c.stock} (pediste ${inten.quantidade})`);
      } else {
        notaStock = Math.min(1, 0.6 + Math.log1p(c.stock) / 10);
        motivos.push(c.stock === 1 ? "1 unidade disponível" : `${c.stock} unidades disponíveis`);
      }
    }

    const notaRelevancia = relMax > 0 && c.relevancia != null ? c.relevancia / relMax : 0.5;

    // Termos: fração dos termos da pergunta presentes em nome/negócio/categoria.
    let notaTermos = 0.5;
    if (inten.termos.length) {
      const textoItem = normalizarTexto(`${c.nome} ${c.negocio} ${c.categoria}`);
      const presentes = inten.termos.filter((termo) => textoItem.includes(termo)).length;
      notaTermos = presentes / inten.termos.length;
    }

    let pontuacao =
      ((notaPreco * pesos.preco +
        notaDistancia * pesos.distancia +
        notaStock * pesos.stock +
        notaRelevancia * pesos.relevancia +
        notaTermos * pesos.termos) /
        pesoTotal) *
      100;
    // Penalizações multiplicativas: ser o mais barato/perto não compensa
    // não ter o produto, nem ter menos do que a quantidade pedida.
    if (c.stock != null && c.stock <= 0) pontuacao *= 0.45;
    else if (inten.quantidade != null && c.stock != null && c.stock < inten.quantidade) {
      pontuacao *= 0.8;
    }

    return { ...c, pontuacao: Math.round(pontuacao * 10) / 10, motivos };
  });

  pontuados.sort(
    (a, b) =>
      b.pontuacao - a.pontuacao ||
      (a.precoKz ?? Infinity) - (b.precoKz ?? Infinity) ||
      (a.distanciaKm ?? Infinity) - (b.distanciaKm ?? Infinity),
  );
  return pontuados.slice(0, Math.max(0, limite));
}

// ---------------------------------------------------------------------------
// Resumo local (sem IA)
// ---------------------------------------------------------------------------

/**
 * Resumo determinístico em português a partir dos resultados já classificados.
 * É o fallback do Worker quando nenhum provedor de IA responde: a pessoa
 * recebe sempre uma resposta útil, nunca um erro seco.
 */
export function resumoLocal(intencao, resultados) {
  const itens = Array.isArray(resultados) ? resultados : [];
  if (itens.length === 0) {
    const teto = intencao?.precoMaxKz != null ? ` até ${formatarKz(intencao.precoMaxKz)}` : "";
    return {
      resumo: `Não encontrei resultados${teto} para essa procura. Tenta com outras palavras ou sem limite de preço.`,
      sugestoes: ["Tirar o limite de preço", "Procurar só pelo nome do produto"],
    };
  }
  const comPreco = itens.filter((c) => c.precoKz != null);
  const maisBarato = comPreco.length
    ? comPreco.reduce((a, b) => (b.precoKz < a.precoKz ? b : a))
    : null;
  const comDistancia = itens.filter((c) => c.distanciaKm != null);
  const maisPerto = comDistancia.length
    ? comDistancia.reduce((a, b) => (b.distanciaKm < a.distanciaKm ? b : a))
    : null;

  const partes = [
    itens.length === 1
      ? "Encontrei 1 resultado."
      : `Encontrei ${itens.length} resultados.`,
  ];
  if (maisBarato) {
    partes.push(
      `O mais barato é ${maisBarato.nome || "o primeiro resultado"}` +
        `${maisBarato.negocio ? ` (${maisBarato.negocio})` : ""} por ${formatarKz(maisBarato.precoKz)}.`,
    );
  }
  if (maisPerto && maisPerto !== maisBarato) {
    partes.push(
      `O mais perto de ti é ${maisPerto.nome || "outro resultado"}` +
        `${maisPerto.negocio ? ` (${maisPerto.negocio})` : ""}, ` +
        `a ${maisPerto.distanciaKm.toFixed(1).replace(".", ",")} km.`,
    );
  }
  const sugestoes = [];
  if (!intencao?.querMaisBarato) sugestoes.push("Mostrar só o mais barato");
  if (!intencao?.querPerto) sugestoes.push("Mostrar o mais perto de mim");
  if (intencao?.precoMaxKz == null) sugestoes.push("Filtrar por preço máximo");
  return { resumo: partes.join(" "), sugestoes: sugestoes.slice(0, 3) };
}
