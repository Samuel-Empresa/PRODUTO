# PRODUTO — Progresso

Plataforma de Catálogo e Busca Conversacional para Negócios Locais (Luanda).
Nome temporário **PRODUTO**; candidato **Vitralia** por confirmar por Samuel (domínio/marca não verificados em registo).

## Feito e testado
- **2026-12-21 — Esquema Supabase** aplicado via MCP (`esquema_inicial_produto`): `categories`, `businesses`, `business_private` (NIF/alvará sem leitura pública), `products`, `synonyms`, `need_cache`, `search_history`; RLS leitura pública só de catálogo ativo, escrita só dono autenticado; índices bairro/categoria/preço/trigram. SQL em `supabase/migrations/0001_esquema_inicial.sql`.
- **Seed de exemplo** (`supabase/seed_exemplo.sql`, `is_exemplo=true`, fictício): 3 negócios (alimentar Sapú, barbearia Kilamba Kiaxi, telemóveis Viana), 7 produtos/serviços (arroz 1 kg 750 KZ, S20 usado, A14 mais barato…), 3 categorias, sinónimos. Verificado: contagens 3/7/3.
- **Upstash Vector**: 5 itens de exemplo inseridos (upsert-data, BGE_M3). Query de teste "loja perto de mim que vende um kilo de arroz a 750KZ" → Arroz 1 kg score 0,824 em primeiro. Busca semântica provada.
- Frontend Astro e Worker proxy IA + módulo de busca: em desenvolvimento (ver abaixo quando concluírem).

## Decisões
- NIF/alvará em tabela separada sem política pública (segurança da documentação).
- Embeddings do lado do Upstash (BGE_M3 multilingue), sem chave de embeddings extra.
- IA com fallback OpenRouter→Groq→Kafox no Worker; chaves nunca no browser. Gemini adiado por Samuel.
- Sem gastos, sem contas novas, sem lançamento público. Deploy só pré-visualização temporária se necessário.

## Bloqueios / por provar
- Push GitHub pode falhar com 403 da integração (histórico); código guardado localmente em `~/workspace/produto/`.
- Repositório `Samuel-Empresa/PRODUTO` público — decisão de Samuel tornar privado.
- Nome final, domínio, custos: decisão de Samuel.
- Dashboard admin Next.js: depois do MVP sólido.

## Próximos passos
1. Frontend Astro + Worker testados e ligados (Supabase REST leitura pública + Worker).
2. Push para GitHub; pré-visualização Cloudflare Pages temporária.
3. Captura de negócios reais (formulário/onboarding) e dashboard admin.
4. Voz, mapas/distância real, cache necessidades→respostas em produção.

## Atualização 2026-12-21 (MVP montado)
- **Frontend Astro** (`apps/web/`): busca conversacional texto+voz (Web Speech pt-AO), cards Saber mais/WhatsApp/Localização, mini-site por negócio, MiniSearch + intenção (preço máximo, mais barato, perto de mim), dados de exemplo fictícios marcados, leitura Supabase REST se variáveis existirem. Build OK: 10 páginas, 116 KB; astro check 0 erros; 8 consultas de teste corretas (arroz 750 Kz primeiro; S20→A14 mais barato primeiro).
- **Worker IA** (`apps/worker/`) + **módulo busca** (`packages/busca/`): intenção PT, ranking explicável, fallback OpenRouter→Groq→Kafox, proxy vetorial Upstash, cache, rate limit, CORS restrito, saneamento (NIF/contactos fora do prompt). Testes: busca 20/20, worker 15/15.
- **GitHub**: push conseguido para `Samuel-Empresa/PRODUTO` main, commit `03ba236e566900827b4bce2bdbdcd92f56d86a74`.
- Por provar: Supabase REST real no frontend (sem anon key configurada), voz em browser real, Worker contra serviços reais e deploy, rota/modelo Kafox, pré-visualização Cloudflare Pages. Dashboard admin Next.js fica para depois do MVP sólido.

## Atualização 2026-12-21 (pré-visualização visível)
- **Link de pré-visualização temporário (testado HTTP 200)**: https://sskanfxoxfydddtexaxp.supabase.co/functions/v1/preview/ — Edge Function `preview` no Supabase a servir o build Astro (noindex). Páginas negócio e /registar/ testadas 200.
- **Cloudflare bloqueado**: Pages e Workers devolvem 403 "email must be verified" — Samuel precisa verificar o e-mail da conta Cloudflare; depois migrar a pré-visualização para Pages.
- **Supabase anon/publishable key**: `get_publishable_keys` via MCP devolve 403 (scope não concedido); frontend continua com dados de exemplo marcados até a chave ser obtida no painel Supabase (Settings → API) e configurada como PUBLIC_SUPABASE_ANON_KEY. Nunca service_role no browser.
- **Worker IA**: não deployado (Cloudflare bloqueado + secrets do cofre não injetáveis); código e testes prontos em apps/worker.
- Novo: página /registar/ (onboarding simples de negócio, guarda local nesta fase), base path configurável (PUBLIC_BASE_PATH), links relativos à base, meta noindex na pré-visualização.
