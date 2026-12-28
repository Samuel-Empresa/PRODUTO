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
npm test         # busca + voz + assistente/registo/PWA (node --test, 13 testes)
npm run check    # astro check
```

## O que já faz

- **Página inicial** (`src/pages/index.astro`): cartão de busca em vidro
  (glassmorphism do `design_ui_ux.md`), exemplos clicáveis, feed de
  resultados em cartões com **Saber mais**, **Conversar WhatsApp**
  (mensagem pré-preenchida) e **Localização** (Google Maps).
- **Busca por voz**: Web Speech API (`pt-AO`, `src/lib/voz.ts`), com estado
  "A ouvir…", transcrição interina no campo, melhor alternativa por
  confiança e erros em português com fallback para escrita onde o browser
  não suporta. A lógica de transcrição é a de `packages/busca/src/voz.js`,
  testada em Node com reconhecimento falso. Botão "Ouvir a resposta" usa a
  síntese de voz do browser (sem custo).
- **Busca local** (`src/lib/busca.ts`): MiniSearch sobre produtos/serviços
  + intenção do pacote partilhado `packages/busca` (a mesma do Worker) —
  preço em dígitos ou por extenso (`arroz 750Kz`, `até 150 mil`,
  `setecentos e cinquenta kwanzas`), `mais barato`, `perto de mim` (pede
  localização; sem permissão, mostra toda Luanda), bairro (`em Viana`),
  stock, semelhante a um modelo e sinónimos PT-AO expandidos no índice e
  na consulta (fone/celular→telemóvel, cantina↔mercearia, kilo→kg,
  candongueiro→táxi, ténis→sapatilhas). Acessórios/reparação não ganham o
  "telemóvel mais barato". Se nada couber no orçamento, mostra os preços
  mais próximos e avisa.
- **SEO/GEO pronto, sem lançar** (`src/lib/seo.ts`): meta description,
  canonical, Open Graph/Twitter (`public/og-image.png`), geo de Luanda,
  JSON-LD `WebSite`+`SearchAction`, `LocalBusiness` (subtipos GroceryStore/
  HairSalon/MobilePhoneStore/…) com ofertas `Product`/`Service` em AOA,
  coordenadas e WhatsApp, `ItemList`/`BreadcrumbList`, `sitemap.xml` e
  `robots.txt` gerados no build, páginas estáticas por bairro
  (`/bairro/<slug>/`) e por categoria (`/categoria/<slug>/`) com títulos em
  português. A pré-visualização continua **noindex**; no lançamento define-se
  `PUBLIC_SITE_URL` com o domínio real e tira-se o noindex.
- **Assistente IA (chat)** na página inicial (`src/lib/assistente.ts`):
  a busca local encontra candidatos reais do catálogo e o Worker
  (`PUBLIC_WORKER_URL`, por defeito o de pré-visualização;
  `POST /api/busca-ia`) ordena/resume. Regra dura: nunca inventa negócios
  nem preços — a resposta do Worker só é aceite se os ids forem dos
  candidatos enviados e os preços do resumo existirem no catálogo/pergunta;
  cartões mostrados são sempre os dados locais. Sem resultados ou com o
  Worker em baixo/sem secrets, responde o resumo local e sugere reformular.
- **PWA instalável + offline básico**: `public/manifest.webmanifest`,
  ícones gerados do `favicon.svg` (`public/icons/`, 192/512/maskable/apple),
  `public/sw.js` (shell em pré-cache, navegações rede-primeiro com
  `offline.html`, estáticos stale-while-revalidate, último catálogo
  Supabase guardado; POST nunca em cache) registado só em produção+HTTPS.
  Nome temporário PRODUTO e noindex mantidos.
- **Registo agregado de buscas** (`src/lib/registo-busca.ts`): envia para
  `search_history` (REST, publishable key) só a consulta normalizada
  (emails/links/telefones apagados) + nº de resultados, uma vez por
  consulta/sessão, falha silenciosa. Política actual: insert anon com
  query ≤ 200 (migração 0002); leitura só admin.
- **Acessibilidade mobile**: skip-link, foco visível, aria-labels nos
  cartões/chat, alvos táteis ≥ 44px, contraste do botão WhatsApp corrigido
  (3,0:1 → 5,3:1). Sem imagens de conteúdo (só ícones), por isso nada de
  lazy-load a aplicar.
- **Páginas legais rascunho**: `/privacidade/` e `/termos/` em português
  simples, marcadas pré-lançamento, ligadas nos rodapés e no sitemap.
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

- IA real depende dos secrets do Worker (OpenRouter/Groq/Kafox): sem eles,
  o assistente usa o resumo local do Worker/frontend — provado contra o
  Worker real (`fonte: "local"`). Embeddings/Upstash no frontend: depois.
- Voz depende do browser (Chrome/Android costuma suportar; nem todos).
- Sem cadastro de negócios, contas, anúncios nem painel — fora deste MVP.
- Distância é em linha recta (haversine), não tempo de caminho.
- Nome **PRODUTO** é temporário; não fechar marca/domínio aqui.
