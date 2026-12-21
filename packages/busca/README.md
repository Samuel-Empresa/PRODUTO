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
- **Quantidade/unidade**: "2 sacos", "5 kg", "quero 3".
- **Termos** do produto, já sem palavras de intenção nem stopwords.
- Números à portuguesa: `1.500`, `1,5 mil`, `2 milhões`.

## Ranking

Pontuação explicável por preço, distância (escala log), stock, relevância
(ex.: score vetorial) e correspondência de termos, com pesos que se adaptam
ao pedido ("mais barato" pesa preço; "perto de mim" pesa distância).
Sem stock — ou com menos do que a quantidade pedida — penaliza
multiplicativamente: ser o mais barato não compensa não ter o produto.
Preço/distância desconhecidos pontuam a meio, nunca no topo.

Candidatos aceitam os formatos do Supabase/Minisearch/Upstash
(`preco_kz|preco|price`, `stock|unidades_disponiveis|units_available`,
`nome|name`, `metadata{…}`, `lat/lng` ou `distancia_km`).

## Testes

```bash
npm test   # node --test, 20 testes
```
