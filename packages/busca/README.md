# @produto/busca

Lógica pura da busca conversacional, sem dependências. Corre igual no
browser (Astro), no Cloudflare Worker (`apps/worker`) e em Node.

```js
import { extrairIntencao, classificarResultados, resumoLocal } from "@produto/busca";

const intencao = extrairIntencao("loja perto de mim que vende arroz a 750KZ");
// { termos: ["arroz"], precoAlvoKz: 750, precoMaxKz: null, querPerto: true,
//   querMaisBarato: false, quantidade: null, ordenacao: "distancia", … }

const resultados = classificarResultados(candidatos, intencao, {
  localizacao: { lat: -8.944, lng: 13.28 }, // opcional, com consentimento
  limite: 10,
});
// ordenados, cada um com pontuacao 0–100 e motivos em português

const { resumo, sugestoes } = resumoLocal(intencao, resultados);
```

## O que extrai

- **Preço máximo** (filtra): "até 750KZ", "no máximo 15 mil", "menos de…",
  "entre 20 mil e 35 mil".
- **Preço-alvo** (orienta o ranking, não exclui): "arroz a 750KZ".
- **Mais barato**: "mais barato", "menor preço", "mais económico".
- **Perto**: "perto de mim", "mais perto", "num raio de 2 km".
- **Quantidade/unidade**: "2 sacos", "5 kg", "quero 3", "um kilo", "meio quilo".
- **Semelhante**: "celular semelhante ao S20" (`querSemelhante` + `referencia`).
- **Bairro**: "barbearia em Viana", "cantina no Cazenga" (`bairro`).
- **Stock**: "com stock", "ainda tem", "pronta entrega".
- **Termos** do produto, já sem palavras de intenção nem stopwords, mais
  `termosExpandidos` com sinónimos PT-AO (`src/sinonimos.js`): fone/celular→
  telemóvel, cantina/mercearia→loja, kilo/quilo→kg, kz→kwanza,
  candongueiro/kupapata→táxi, ténis→sapatilhas, remédio→farmácia, etc.
  Corte e barba são grupos separados de propósito.
- Números à portuguesa: `1.500`, `1,5 mil`, `2 milhões` — e **por extenso**
  (voz): "setecentos e cinquenta kwanzas", "até cento e cinquenta mil".

## Voz (`src/voz.js`)

Parsing puro da transcrição Web Speech, testável sem browser: limpar
("s 20"→"s20", sem estragar "a 750 kz"), escolher a melhor alternativa por
confiança, separar interino/final (`devePesquisar`), traduzir erros para
português com fallback para escrita. O frontend liga isto ao
`SpeechRecognition` real (`apps/web/src/lib/voz.ts`).

## Ranking

Pontuação explicável por preço (escala log amortecida; abaixo do preço-alvo
é bom, faixa pedida não premeia só o mais barato), distância (escala
absoluta: 400 m é perto em qualquer procura), stock, relevância (ex.: score
vetorial), correspondência de termos por sinónimo, bairro pedido (quase
filtro) e semelhança à referência (exacto > variante FE/Pro > alternativa;
com "mais barato" a alternativa barata ganha, sem isso o exacto ganha).
Pesos adaptam-se ao pedido ("mais barato" pesa preço e desliga distância;
"perto de mim" pesa distância).
Sem stock — ou com menos do que a quantidade pedida — penaliza
multiplicativamente: ser o mais barato não compensa não ter o produto.
Preço/distância desconhecidos pontuam a meio, nunca no topo.

Candidatos aceitam os formatos do Supabase/Minisearch/Upstash
(`preco_kz|preco|price`, `stock|unidades_disponiveis|units_available`,
`nome|name`, `metadata{…}`, `lat/lng` ou `distancia_km`).

## Testes

```bash
npm test   # node --test, 37 testes
```
