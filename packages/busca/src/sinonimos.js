// Sinónimos PT-AO do catálogo — como as pessoas em Luanda dizem as coisas.
//
// Cada grupo: [canónico, ...equivalentes]. Tudo em minúsculas e sem acentos
// (a forma que normalizarTexto produz). A expansão é para CORRESPONDÊNCIA,
// não para substituição cega: "corte" e "barbearia" são grupos separados
// (quem pede corte não quer só barba desenhada), mas "celular", "fone" e
// "telemóvel" são a mesma coisa e têm de encontrar o mesmo produto.
//
// Usado por: extrairIntencao (termosExpandidos), ranking (nota de termos),
// frontend MiniSearch (expansão no índice + canónico na consulta) e chave
// do need_cache (a mesma necessidade dita de duas maneiras = mesma chave).

/** Forma base leve: singulariza plurais comuns (telemóveis→telemovel). */
export function formaBase(termo) {
  let t = String(termo ?? "").toLowerCase();
  if (t.length <= 3) return t;
  if (t.endsWith("oes")) t = `${t.slice(0, -3)}ao`; // botijões→botijao (consistente dos dois lados)
  else if (t.endsWith("eis")) t = `${t.slice(0, -3)}el`; // telemoveis→telemovel
  else if (t.endsWith("ais")) t = `${t.slice(0, -3)}al`;
  else if (t.endsWith("es") && t.length > 4) t = t.slice(0, -2); // celulares→celular
  else if (t.endsWith("s")) t = t.slice(0, -1); // lojas→loja, tenis→teni (consistente)
  return t;
}

export const GRUPOS_SINONIMOS = [
  // Telemóveis e electrónica
  ["telemovel", "celular", "telefone", "smartphone", "fone"],
  ["ecra", "tela", "display"],
  ["reparacao", "conserto", "arranjo", "arranjar", "consertar"],
  ["bateria", "pilha"],
  ["carregador", "carregamento"],
  ["capa", "protecao"],
  ["pelicula", "vidro"],
  ["auscultadores", "auriculares", "fones"], // "fones" (plural) = auscultadores; "fone" = telemóvel
  ["computador", "pc", "laptop", "portatil"],
  ["televisao", "tv", "televisor"],
  ["geleira", "frigorifico", "geladeira"],
  ["fogao", "cozinha"],
  ["ventoinha", "ventilador", "abanico"],
  ["gerador", "grupo"],
  // Lojas e comércio
  ["loja", "cantina", "mercearia", "mercado", "supermercado", "quiosque", "banca"],
  ["barbearia", "barbeiro"],
  ["corte", "cabelo"],
  ["barba", "barbear"],
  ["beleza", "cabeleireiro", "cabeleireira", "unhas", "manicure", "pedicure", "trancas", "peruca", "maquilhagem", "salao"],
  ["padaria", "padeiro", "pastelaria"],
  ["pao", "paes"],
  ["bolo", "doce"],
  ["farmacia", "medicamento", "remedio", "farmacias"],
  ["restaurante", "comida", "almoco", "jantar", "refeicao", "lanchonete"],
  ["talho", "acougue"],
  ["peixaria", "peixe", "pescado"],
  ["frango", "galinha"],
  ["carne", "bife"],
  ["bebida", "cerveja", "refrigerante", "gasosa", "sumo"],
  // Alimentar / mercearia
  ["massa", "esparguete", "macarrao"],
  ["oleo", "azeite"],
  ["agua", "bidon", "garrafao"],
  ["gas", "botija"],
  ["farinha", "fuba"],
  ["acucar"],
  ["arroz"],
  ["feijao"],
  ["leite"],
  ["sal"],
  ["sabao", "detergente"],
  ["fralda"],
  // Unidades e moeda
  ["kg", "kilo", "quilo", "quilograma"],
  ["kwanza", "kz"],
  ["litro", "litros"],
  ["duzia"],
  ["saco"],
  ["caixa"],
  ["pacote"],
  // Transporte
  ["taxi", "candongueiro", "kupapata", "mototaxi"],
  ["mota", "moto", "motociclo"],
  ["carro", "automovel", "viatura"],
  ["combustivel", "gasolina", "gasoleo", "diesel"],
  ["transporte", "boleia", "entrega", "delivery", "domicilio"],
  // Moda
  ["roupa", "vestuario", "camisola", "tshirt", "camisa", "calca", "vestido", "saia"],
  ["sapatilhas", "tenis", "calcado", "sapato", "sandalia", "chinelo"],
  // Casa e serviços
  ["arrendamento", "aluguer", "alugar", "arrendar", "renda", "quarto", "casa", "apartamento"],
  ["explicacao", "aula", "explicador", "professor"],
  ["fotografia", "foto", "fotografo"],
  ["impressao", "imprimir", "copia", "fotocopia"],
  ["recarga", "saldo", "unitel", "africell"],
  ["internet", "wifi", "dados"],
  ["multicaixa", "tpa", "levantamento", "atm", "banco"],
  ["canalizacao", "canalizador", "entupimento"],
  ["electricista", "eletricista", "electricidade"],
  ["mecanico", "oficina"],
  ["costura", "costureira", "alfaiate"],
  ["limpeza", "domestica", "empregada"],
];

const MAPA = new Map(); // formaBase(termo) -> grupo (array)
for (const grupo of GRUPOS_SINONIMOS) {
  for (const termo of grupo) {
    const base = formaBase(termo);
    if (!MAPA.has(base)) MAPA.set(base, grupo);
  }
}

/** Grupo de sinónimos de um termo (já normalizado), ou [termo] se não houver. */
export function grupoSinonimos(termo) {
  const t = String(termo ?? "");
  return MAPA.get(formaBase(t)) ?? [t];
}

/** Forma canónica: celular/fone/telefone -> telemovel; kilo/quilo -> kg. */
export function canonicalizarTermo(termo) {
  return grupoSinonimos(termo)[0];
}

/** Todos os equivalentes de um termo, incluindo ele próprio. */
export function expandirTermo(termo) {
  const grupo = grupoSinonimos(termo);
  return grupo.includes(termo) ? [...grupo] : [termo, ...grupo];
}

/** Expande uma lista de termos para todos os equivalentes (sem duplicados). */
export function expandirTermos(termos) {
  const saida = [];
  for (const termo of termos ?? []) {
    for (const equivalente of expandirTermo(termo)) {
      if (!saida.includes(equivalente)) saida.push(equivalente);
    }
  }
  return saida;
}

/** Tokens (forma base) de um texto já normalizado, para correspondência. */
export function tokensBase(textoNormalizado) {
  return new Set(
    String(textoNormalizado ?? "")
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map(formaBase),
  );
}

/**
 * Um termo da pergunta corresponde a um conjunto de tokens do candidato?
 * Sim se qualquer sinónimo do termo estiver nos tokens. Termos com dígitos
 * (modelos: s20, a14) também correspondem por substring (s20 em s20fe).
 */
export function termoCorresponde(termo, tokensCandidato) {
  for (const equivalente of expandirTermo(termo)) {
    if (tokensCandidato.has(formaBase(equivalente))) return true;
  }
  if (/\d/.test(termo)) {
    for (const token of tokensCandidato) {
      if (token.includes(termo)) return true;
    }
  }
  return false;
}
