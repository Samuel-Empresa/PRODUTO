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
// Sinónimos PT-AO vivem em sinonimos.js e o parsing de voz em voz.js;
// ambos são re-exportados aqui para quem importa o pacote.

import {
  expandirTermos,
  canonicalizarTermo,
  tokensBase,
  termoCorresponde,
} from "./sinonimos.js";

export {
  GRUPOS_SINONIMOS,
  formaBase,
  grupoSinonimos,
  canonicalizarTermo,
  expandirTermo,
  expandirTermos,
  tokensBase,
  termoCorresponde,
} from "./sinonimos.js";
export {
  limparTranscricao,
  escolherMelhorTranscricao,
  extrairTranscricaoEvento,
  vozSuportada,
  construtorReconhecimento,
  mensagemErroVoz,
} from "./voz.js";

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
  "meu", "minha", "nosso", "nossa", "bairro", "custa", "custam", "quanto", "valor",
  "ainda", "agora", "hoje", "amanha", "olha", "alternativa", "igual", "mesmo",
  "mesma", "outro", "outra", "outros", "outras", "quaisquer", "alguma", "coisa",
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

// ---------------------------------------------------------------------------
// Números falados (voz): "setecentos e cinquenta", "quinze mil",
// "cento e cinquenta mil", "dois milhoes". A transcrição de voz raramente
// traz dígitos, por isso a intenção tem de perceber números por extenso.
// ---------------------------------------------------------------------------

const NUMEROS_FALADOS = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezasseis: 16,
  dezesseis: 16, dezassete: 17, dezessete: 17, dezoito: 18, dezanove: 19,
  dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100,
  cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300,
  quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500,
  seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
};

/** Converte uma sequência de palavras-número ("cento e cinquenta mil"). */
export function parseNumeroFalado(texto) {
  const palavras = normalizarTexto(texto).split(/\s+/).filter((p) => p && p !== "e");
  if (palavras.length === 0) return null;
  let total = 0;
  let atual = 0;
  let viu = false;
  for (const palavra of palavras) {
    if (palavra === "mil") {
      total += (atual || 1) * 1_000;
      atual = 0;
      viu = true;
    } else if (palavra === "milhao" || palavra === "milhoes") {
      total += (atual || 1) * 1_000_000;
      atual = 0;
      viu = true;
    } else if (palavra in NUMEROS_FALADOS) {
      atual += NUMEROS_FALADOS[palavra];
      viu = true;
    } else {
      return null;
    }
  }
  return viu ? total + atual : null;
}

/**
 * Procura preços por extenso na frase normalizada. Só aceita a sequência
 * quando o contexto é monetário: moeda a seguir ("... kwanzas") ou teto
 * antes ("ate quinze mil", "menos de mil"). Devolve {valor, teto} ou null.
 */
function precoFalado(t) {
  const palavras = t.split(/\s+/);
  const ehNumero = (p) => p in NUMEROS_FALADOS || p === "mil" || p === "milhao" || p === "milhoes";
  for (let i = 0; i < palavras.length; i += 1) {
    if (!ehNumero(palavras[i])) continue;
    let j = i;
    const sequencia = [];
    while (j < palavras.length && (ehNumero(palavras[j]) || palavras[j] === "e")) {
      sequencia.push(palavras[j]);
      j += 1;
    }
    while (sequencia.at(-1) === "e") sequencia.pop();
    const valor = parseNumeroFalado(sequencia.join(" "));
    const depois = palavras[j] ?? "";
    const antes = palavras.slice(Math.max(0, i - 3), i).join(" ");
    const comMoeda = /^(kz|kwanzas?)$/.test(depois);
    const teto = /\b(ate|maximo|menos de|abaixo de|nao passa de)$/.test(antes.trim()) ||
      /\b(ate|menos|abaixo|maximo)\b/.test(antes);
    // Sem moeda nem teto, só "X mil/milhoes" conta como preço (quantidades
    // pequenas por extenso são quantidade, não preço).
    const grande = sequencia.includes("mil") || sequencia.includes("milhao") || sequencia.includes("milhoes");
    if (valor != null && valor > 0 && (comMoeda || teto || grande)) {
      return { valor, teto: teto && !comMoeda ? true : teto };
    }
    i = j - 1;
  }
  return null;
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
  "kg", "kilo", "kilos", "quilo", "quilos", "quilogramas", "quilograma",
  "g", "gramas", "litros", "litro", "l", "ml", "sacos", "saco",
  "pacotes", "pacote", "caixas", "caixa", "unidades", "unidade", "duzias",
  "duzia", "garrafas", "garrafa", "latas", "lata", "pecas", "peca",
  "bidons", "bidon", "garrafoes", "garrafao", "botijas", "botija",
];

/** Unidade canónica: kilo/quilo/quilogramas -> kg, litros -> litro, etc. */
function unidadeCanonica(unidade) {
  if (!unidade) return null;
  if (["kilo", "kilos", "quilo", "quilos", "quilograma", "quilogramas"].includes(unidade)) return "kg";
  return canonicalizarTermo(unidade.replace(/s$/, "")) === "kg"
    ? "kg"
    : unidade.replace(/oes$/, "ao").replace(/s$/, "");
}

// Bairros/municípios de Luanda reconhecidos na pergunta ("barbearia em
// Viana", "cantina no Cazenga"): normalizado -> nome para mostrar.
export const BAIRROS_LUANDA = {
  "sapu 2": "Sapú 2", sapu: "Sapú", "kilamba kiaxi": "Kilamba Kiaxi",
  kilamba: "Kilamba", viana: "Viana", cazenga: "Cazenga", maianga: "Maianga",
  ingombota: "Ingombota", talatona: "Talatona", sambizanga: "Sambizanga",
  rangel: "Rangel", belas: "Belas", cacuaco: "Cacuaco", zango: "Zango",
  camama: "Camama", benfica: "Benfica", mutamba: "Mutamba",
  alvalade: "Alvalade", maculusso: "Maculusso", palanca: "Palanca",
  golfe: "Golfe", "golf 2": "Golf 2", cuca: "Cuca", petrangol: "Petrangol",
  "boa vista": "Boa Vista", prenda: "Prenda", "rocha pinto": "Rocha Pinto",
  "morro bento": "Morro Bento", futungo: "Futungo", sequele: "Sequele",
  catete: "Catete", "ilha de luanda": "Ilha de Luanda", corimba: "Corimba",
  samba: "Samba", "nova vida": "Nova Vida", "vila alice": "Vila Alice",
  kinaxixi: "Kinaxixi", "primeiro de maio": "1.º de Maio",
};

function extrairBairro(t) {
  // Frases mais longas primeiro ("sapu 2" antes de "sapu").
  const chaves = Object.keys(BAIRROS_LUANDA).sort((a, b) => b.length - a.length);
  for (const chave of chaves) {
    if (new RegExp(`\\b(?:em|no|na|do|da|de)?\\s*${chave.replace(/ /g, "\\s+")}\\b`).test(t)) {
      // "de" solto é fraco demais ("corte de cabelo" não é bairro); exige
      // preposição de lugar ou o nome do bairro sozinho na frase.
      const comPreposicao = new RegExp(
        `\\b(?:em|no|na|do|da|para o|para a|para)\\s+${chave.replace(/ /g, "\\s+")}\\b`,
      ).test(t);
      const sozinho = t === chave || new RegExp(`^${chave.replace(/ /g, "\\s+")}\\b`).test(t);
      if (comPreposicao || sozinho || chave.includes(" ")) return BAIRROS_LUANDA[chave];
    }
  }
  return null;
}

/**
 * Extrai a intenção de uma pergunta em português.
 * @returns {{
 *   textoOriginal: string, termos: string[],
 *   precoMaxKz: number|null, precoMinKz: number|null, precoAlvoKz: number|null,
 *   querMaisBarato: boolean, querPerto: boolean, distanciaMaxKm: number|null,
 *   quantidade: number|null, unidade: string|null, comStock: boolean,
 *   querSemelhante: boolean, referencia: string|null, querPreco: boolean,
 *   bairro: string|null, termosExpandidos: string[],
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
  if (precoMaxKz == null && precoMinKz == null && precoAlvoKz == null) {
    // Voz: preço por extenso ("arroz a setecentos e cinquenta kwanzas",
    // "telemovel ate cento e cinquenta mil").
    const falado = precoFalado(t);
    if (falado) {
      if (falado.teto) precoMaxKz = falado.valor;
      else precoAlvoKz = falado.valor;
    }
  }

  // --- preferências ---
  const querMaisBarato =
    /\b(mais barato|mais barata|menor preco|preco mais baixo|mais economico|mais economica|baratinho|em conta)\b/.test(t);
  const querPerto =
    /\b(perto de mim|perto daqui|aqui perto|mais perto|mais proximo|mais proxima|nas proximidades|perto|proximo de mim|proxima de mim|no meu bairro|aqui no bairro|perto de casa)\b/.test(t);
  const comStock =
    /\b(com stock|em stock|tem stock|pronta entrega|ainda tem|tem disponivel|disponivel agora|disponivel hoje|disponivel)\b/.test(t);
  const querPreco = /\b(quanto custa|quanto e|qual o preco|preco de|valor de)\b/.test(t);

  // "semelhante ao S20", "parecido com o A14", "alternativa ao iPhone":
  // guarda a referência — o ranking premeia quem se apresenta como
  // alternativa a esse modelo (tags/descrição), sem excluir o original.
  const mSemelhante = t.match(
    /\b(?:semelhante|parecido|parecida|alternativa|igual)\s+(?:ao|a|com o|com a|do|da)?\s*([a-z0-9][a-z0-9-]*)/,
  );
  const querSemelhante = Boolean(mSemelhante) || /\bsemelhante\b/.test(t);
  const referencia = mSemelhante ? mSemelhante[1] : null;
  const bairro = extrairBairro(t);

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
    unidade = unidadeCanonica(mQtd[2]);
  } else {
    // Voz/quantidade por extenso: "um kilo de arroz", "dois sacos",
    // "meio kilo", "uma duzia de ovos".
    const mFalada = t.match(
      new RegExp(
        String.raw`\b(meio|meia|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(${UNIDADES.join("|")})\b`,
      ),
    );
    if (mFalada) {
      quantidade =
        mFalada[1] === "meio" || mFalada[1] === "meia"
          ? 0.5
          : parseNumeroFalado(mFalada[1]);
      unidade = unidadeCanonica(mFalada[2]);
    }
  }
  if (quantidade == null) {
    // "quero 2", "preciso de 3" — número sem moeda/unidade logo após o verbo.
    quantidade = primeiroValor(
      t,
      new RegExp(String.raw`\b(?:quero|preciso de|procuro|comprar)\s+(${NUM})\b(?!\s*(?:kz|kwanzas?|km))`),
    );
  }

  // --- termos do produto ---
  const bairroNormalizado = bairro ? normalizarTexto(bairro) : null;
  const termos = t
    .replace(new RegExp(String.raw`\b(?:${VALOR})\s*(?:kz|kwanzas?|km|quilometros?)\b`, "g"), " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(
      (p) =>
        p.length >= 2 &&
        !STOPWORDS.has(p) &&
        !UNIDADES.includes(p) &&
        !/^\d+$/.test(p) &&
        // Palavras de número por extenso já viraram preço/quantidade.
        !(p in NUMEROS_FALADOS) &&
        p !== "meio" &&
        p !== "meia",
    )
    .filter((p, i, arr) => arr.indexOf(p) === i)
    // O bairro já vai em `bairro`; fora dos termos para não contar duas vezes.
    .filter((p) => !bairroNormalizado || !bairroNormalizado.split(" ").includes(p));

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
    querSemelhante,
    referencia,
    querPreco,
    bairro,
    termosExpandidos: expandirTermos(termos),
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
    bairro: String(fonte.bairro ?? fonte.neighborhood ?? "").trim(),
    municipio: String(fonte.municipio ?? fonte.municipality ?? "").trim(),
    descricao: String(fonte.descricao ?? fonte.description ?? "").trim(),
    tags: Array.isArray(fonte.tags)
      ? fonte.tags.map((t) => String(t)).join(" ")
      : String(fonte.tags ?? "").trim(),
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
    // Semelhante sem "mais barato": o modelo exacto não deve perder só
    // por ser mais caro que a alternativa — preço pesa menos aí.
    preco: inten.querMaisBarato
      ? 45
      : inten.querSemelhante
        ? 10
        : inten.querPerto && inten.precoAlvoKz == null && inten.precoMaxKz == null
            ? 10
            : inten.precoAlvoKz != null || inten.precoMaxKz != null
              ? 30
              : 20,
    // Quem pede "mais barato" não quer a distância a decidir; quem pede
    // "perto" sem preço, idem ao contrário. Pedindo os dois, ambos pesam.
    distancia: inten.querPerto ? 40 : inten.querMaisBarato ? 5 : 15,
    stock: 15,
    relevancia: 10,
    termos: 20,
    // Bairro dito explicitamente é quase um filtro: pesa a sério.
    bairro: inten.bairro ? 30 : 0,
    semelhante: inten.querSemelhante ? (inten.querMaisBarato ? 10 : 20) : 0,
  };
  const pesoTotal = Object.values(pesos).reduce((a, b) => a + b, 0);

  const pontuados = itens.map((c) => {
    const motivos = [];

    // Preço: mais barato pontua mais; com preço-alvo, mais perto do alvo.
    let notaPreco = 0.5;
    if (c.precoKz != null) {
      if (inten.precoAlvoKz != null && !inten.querMaisBarato) {
        // Abaixo do alvo é bom (quase nota máxima); acima penaliza a sério.
        const desvio = (c.precoKz - inten.precoAlvoKz) / Math.max(inten.precoAlvoKz, 1);
        notaPreco = desvio <= 0 ? Math.max(0.85, 1 + desvio * 0.3) : Math.max(0, 1 - desvio);
        if (Math.abs(desvio) <= 0.1) motivos.push(`perto dos ${formatarKz(inten.precoAlvoKz)} que pediste`);
      } else if (inten.precoMinKz != null && inten.precoMaxKz != null && !inten.querMaisBarato) {
        // Faixa pedida ("entre 2.500 e 3.500"): dentro da faixa está bom;
        // o mais barato da faixa não deve vencer quem corresponde aos termos.
        notaPreco = 0.8;
      } else if (precoMax > precoMin) {
        // Escala log amortecida: um telemóvel de 245 mil não achata a
        // diferença entre 98 mil e 145 mil, e uma diferença pequena
        // (1.000 vs 1.500) não vira nota 1 contra nota 0.
        const escala = (v) => Math.log1p(v);
        notaPreco =
          1 - (escala(c.precoKz) - escala(precoMin)) / (escala(precoMax) - escala(precoMin) + 0.5);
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
      // Escala absoluta (não min-max da lista): 400 m é perto em qualquer
      // procura, 4,5 km é longe — mesmo que seja o mais perto da lista.
      notaDistancia = 1 / (1 + c.distanciaKm / 2);
      if (distMax === distMin) notaDistancia = Math.max(notaDistancia, 0.8);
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
        notaStock = Math.min(1, 0.8 + Math.log1p(c.stock) / 20); // ter stock importa; ter 100 vs 8, pouco
        motivos.push(c.stock === 1 ? "1 unidade disponível" : `${c.stock} unidades disponíveis`);
      }
    }

    const notaRelevancia =
      c.relevancia == null
        ? 0.5
        : relMax > 0 && relMax <= 1
          ? Math.min(1, Math.max(0, c.relevancia))
          : relMax > 0
            ? Math.min(1, Math.max(0, c.relevancia / relMax))
            : 0.5;

    // Termos: fração dos termos presentes (por sinónimo PT-AO: "fone"
    // encontra "telemóvel", "cantina" encontra "mercearia") em
    // nome/negócio/categoria/bairro/tags/descrição.
    const textoItem = normalizarTexto(
      `${c.nome} ${c.negocio} ${c.categoria} ${c.bairro} ${c.municipio} ${c.tags} ${c.descricao}`,
    );
    const tokensItem = tokensBase(textoItem);
    let notaTermos = 0.5;
    if (inten.termos.length) {
      const presentes = inten.termos.filter((termo) => termoCorresponde(termo, tokensItem)).length;
      notaTermos = presentes / inten.termos.length;
    }

    // Bairro pedido: quem está lá ganha; município também conta.
    let notaBairro = 0.5;
    if (inten.bairro) {
      const alvo = normalizarTexto(inten.bairro);
      const onde = normalizarTexto(`${c.bairro} ${c.municipio}`);
      notaBairro = onde.includes(alvo) ? 1 : 0;
      if (notaBairro === 1) motivos.push(`em ${inten.bairro}, como pediste`);
    }

    // Semelhante à referência: apresenta-se como alternativa (tags/
    // descrição) ou é o próprio modelo. Com "mais barato", o preço decide
    // entre eles — a alternativa barata ganha ao original caro.
    let notaSemelhante = 0.5;
    if (inten.querSemelhante) {
      const ref = inten.referencia;
      const mencionaRef = ref ? termoCorresponde(ref, tokensItem) : false;
      const dizSemelhante = /\bsemelhante\b|\balternativa\b/.test(textoItem);
      // Exacto = o modelo é um token do nome sem variante a seguir
      // (S20 sim; S20 FE é variante — semelhante próximo, não o exacto).
      const tokensNome = normalizarTexto(c.nome).split(/[^a-z0-9]+/).filter(Boolean);
      const posRef = ref ? tokensNome.indexOf(ref) : -1;
      const variante =
        posRef >= 0 &&
        ["fe", "pro", "max", "ultra", "plus", "lite", "mini", "note"].includes(tokensNome[posRef + 1]);
      const exacto = posRef >= 0 && !variante;
      notaSemelhante = exacto ? 1 : variante ? 0.75 : mencionaRef || dizSemelhante ? 0.55 : 0;
      if (notaSemelhante > 0 && ref) {
        motivos.push(
          !exacto
            ? `semelhante ao ${ref.toUpperCase()}`
            : `é o ${ref.toUpperCase()} que referiste`,
        );
      }
    }

    let pontuacao =
      ((notaPreco * pesos.preco +
        notaDistancia * pesos.distancia +
        notaStock * pesos.stock +
        notaRelevancia * pesos.relevancia +
        notaTermos * pesos.termos +
        notaBairro * pesos.bairro +
        notaSemelhante * pesos.semelhante) /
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
  if (intencao?.bairro) sugestoes.push(`Só em ${intencao.bairro}`);
  if (!intencao?.querMaisBarato) sugestoes.push("Mostrar só o mais barato");
  if (!intencao?.querPerto) sugestoes.push("Mostrar o mais perto de mim");
  if (intencao?.precoMaxKz == null) sugestoes.push("Filtrar por preço máximo");
  return { resumo: partes.join(" "), sugestoes: sugestoes.slice(0, 3) };
}
