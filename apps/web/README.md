# PRODUTO — frontend web (nome temporário, marca por decidir)

MVP da plataforma de catálogo e busca conversacional para negócios locais
em Luanda. Astro, mobile-first, português de Angola, leve para telemóveis
e dados móveis (sem fontes nem imagens externas; fundo em gradiente CSS —
o vídeo dinâmico do design fica para depois, por custo de dados).

## Correr

```sh
npm install
npm run dev      # desenvolvimento
npm run build    # gera dist/ (site estático)
npm run preview  # pré-visualizar o build
```

## O que já faz

- **Página inicial** (`src/pages/index.astro`): cartão de busca em vidro
  (glassmorphism do `design_ui_ux.md`), exemplos clicáveis, feed de
  resultados em cartões com **Saber mais**, **Conversar WhatsApp**
  (mensagem pré-preenchida) e **Localização** (Google Maps).
- **Busca por voz**: Web Speech API (`pt-AO`), com estado "A ouvir…" e
  desactivação graciosa onde o browser não suporta. Botão "Ouvir a
  resposta" usa a síntese de voz do browser (sem custo).
- **Busca local** (`src/lib/busca.ts`): MiniSearch sobre produtos/serviços
  + extração simples de intenção — preço máximo (`arroz 750Kz`, `até 1.000`),
  `mais barato` (ordena por preço) e `perto de mim` (pede localização e
  ordena por distância; sem permissão, mostra toda Luanda). Sinónimos
  básicos (celular→telemóvel, ténis→sapatilhas, barbeiro→barbearia).
  Se nada couber no orçamento, mostra os preços mais próximos e avisa.
- **Página do negócio / mini-site** (`src/pages/negocio/[slug].astro`):
  gerada no build, com info, catálogo completo e botões fixos de WhatsApp
  e Localização. `/negocio/?slug=...` é o fallback para negócios ainda
  sem página gerada.

## Dados

- Por defeito: `src/data/catalogo-exemplo.json` — **negócios fictícios**
  de Luanda (alimentar com arroz a 750 Kz, barbearias, telemóveis com
  Galaxy S20, padaria, roupa), marcados como exemplo na interface.
  Contactos `2449000000xx` são inventados.
- Com `PUBLIC_SUPABASE_URL` e `PUBLIC_SUPABASE_ANON_KEY` (ver
  `.env.example`), lê do Supabase via REST — tabelas `businesses`,
  `products`, `categories` do esquema
  `../../supabase/migrations/0001_esquema_inicial.sql`, leitura pública
  por RLS, só `ativo = true`. Se falhar ou vier vazio, cai para o exemplo.
  Só a **anon key** (nunca `service_role`): estas variáveis vão para o
  browser.
- As páginas `/negocio/<slug>/` são geradas no build a partir da fonte
  disponível nesse momento; negócios novos aparecem na busca de imediato,
  mas a página bonita deles só no próximo build (o fallback
  `/negocio/?slug=...` funciona já).

## Limitações conhecidas (MVP)

- Sem IA/embeddings ainda: a busca é MiniSearch + regras simples. A busca
  híbrida (Upstash + Worker + IA) é a fase seguinte.
- Voz depende do browser (Chrome/Android costuma suportar; nem todos).
- Sem cadastro de negócios, contas, anúncios nem painel — fora deste MVP.
- Distância é em linha recta (haversine), não tempo de caminho.
- Nome **PRODUTO** é temporário; não fechar marca/domínio aqui.
