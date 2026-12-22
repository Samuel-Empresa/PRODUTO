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

## Atualização 2026-12-21 (outras partes, sem esperar Cloudflare/anon key)
- **Dashboard admin Next.js** (`apps/admin/`, porta 3100): login Supabase Auth por variáveis, moderação pendente→ativo/recusado, gestão negócios/produtos/categorias, estatísticas de busca; modo demo fictício marcado sem variáveis. Build OK (7 rotas), smoke HTTP 200.
- **Registo backend** (`packages/registo/`, testes 12/12): validação NIF, WhatsApp Angola +244 9xx, horário, município Luanda, preço KZ; `/registar/` ligada com erros por campo. Migrações 0002/0003 aplicadas no Supabase: status/moderacao, tabela admins + is_admin(), trigger anti-auto-aprovação, RLS público só aprovado+ativo.
- **Busca** (37/37): ~45 grupos de sinónimos PT-AO, intenção com bairro/semelhante/preços por extenso (voz), ranking afinado; **need_cache ligada ao Worker** (23/23, TTL 24h, chave por necessidade+resultados); voz com parsing testado e fallback texto (browser real por provar).
- **SEO/GEO** (build 25 páginas, astro check 0 erros): meta/OG pt_AO, JSON-LD LocalBusiness/Product AOA (23 blocos válidos), sitemap 24 URLs, robots, páginas por bairro (8) e categoria (4). Noindex mantido até lançamento; falta PUBLIC_SITE_URL real.
- **Captura de negócios** (`docs/captura-negocios.md`): guiões presencial/WhatsApp, 12 objeções, ficha completa, consentimento/privacidade, metas 2 semanas (10–12 publicados Sapú/Kilamba Kiaxi). Ninguém contactado.
- **E2E locais 15/15; suite raiz 87/87; cobertura módulos críticos 97,36% linhas** (busca 99,21%, registo 98,75%).
- Por provar/bloqueios: login/CRUD admin reais e need_cache contra Supabase (faltam anon key + deploy Worker); registo público guarda local até haver conta do dono; migração sinónimos 0004 por aplicar (não bloqueia); voz pt-AO em browser real.
- Espera de Samuel: verificar e-mail Cloudflare; publishable/anon key (Settings → API); criar utilizador Auth e registá-lo em public.admins; decisões nome/domínio/repositório público/NIF obrigatório ou opcional.

## Atualização 2026-12-21 (área do dono do negócio)
- **Área do dono** (`apps/dono/`, Next.js porta 3200, app separada do admin para o dono nunca ver moderação/dados de outros): login/criar conta Supabase Auth por variáveis (mesmo padrão do admin, anon key apenas, nunca service_role); modo demo fictício marcado sem variáveis, com negócio de outro dono fictício que nunca aparece (isolamento visível). Build OK (4 rotas: `/`, `/login`, `/negocios/[id]`), smoke HTTP 200 nas 3 páginas com faixa MODO DEMO.
- **O que o dono faz**: vê só os seus negócios (`owner_id = auth.uid()`, filtro explícito + RLS) com estado em português simples (em análise/visível/não aprovado+motivo/suspenso, só leitura); regista novo negócio (nasce pendente, NIF opcional → `business_private`); edita dados básicos (nome, categoria, bairro, WhatsApp, telefone, horário, descrição, entrega/garantia/promoção); CRUD completo de produtos/serviços (nome, tipo, categoria, preço KZ, stock, unidade, descrição, disponibilidade mostrar/ocultar/esgotado, apagar com confirmação). Erros por campo em português, validações de `packages/registo` reutilizadas.
- **Lógica testável** (`packages/dono/`, 10 testes novos): isolamento por dono, payloads por lista branca sem campos de moderação (status/ativo do negócio/moderado_*/motivo_recusa/is_exemplo/owner_id de outro — anti-auto-aprovação também no cliente), validação edição/novo negócio/produto (preço e categoria obrigatórios), operações demo que recusam tocar no que não é do dono, horário jsonb↔texto. **Suite raiz: 97/97** (87 anteriores + 10).
- **Migração nova: não foi precisa.** Verificado o esquema 0001–0003: RLS "dono gere negocio/produtos/dados privados" (`owner_id = auth.uid()`), dono lê o próprio registo pendente, trigger `proteger_moderacao()` força pendente na criação e bloqueia mudança de estado pelo dono. Nada aplicado remotamente nesta ronda.
- Por provar/bloqueios (honesto): login/criar conta e CRUD reais contra Supabase dependem da publishable/anon key (Samuel: Settings → API) e de conta Auth de dono com negócio associado (`owner_id`); confirmação por email do Auth por confirmar no projeto; sem deploy (Cloudflare continua bloqueado pelo e-mail por verificar); push GitHub continua pendente (aprovação expirada) — código só local, sem tentativa de contornar.

## Atualização 2026-12-21 (procura sem resposta → prioridades de captura)
- **Package novo `packages/procura/`** (JS puro, 10 testes novos): transforma `search_history` (`query`, `resultados`, `created_at` — a tabela não tem bairro/categoria) em prioridades de captura. Normalização PT-AO reutiliza `packages/busca` (sinónimos celular/fone→telemovel, bairro extraído da frase, preço/genéricos fora); só buscas sem resultado ou com poucos (≤2) contam — com resposta suficiente são excluídas; agrupamento por termo normalizado + bairro, com contagem sem/poucos, primeira/última procura, categoria inferida e sugestão de tipo de negócio a captar (prioridades do guião `docs/captura-negocios.md` §6; farmácia/saúde registada mas com aviso para não captar já). Ranking explicável: sem resultado ×2, poucos ×1, recência 7/30 dias, bónus de categoria prioritária — pontos e motivos em português por grupo, mais agregados por categoria e por bairro.
- **Privacidade**: nunca devolve consultas individuais nem texto original, só agregados; grupos com menos de 3 buscas ficam ocultos (resumo só conta quantos); emails/URLs/telefones escritos na consulta são apagados antes de normalizar. A lista "consultas frequentes" do admin passou a respeitar o mesmo limiar mínimo.
- **Admin** (`apps/admin`, página Estatísticas): secção "Prioridades de captura (procura sem resposta)" com tabela termo/bairro/buscas/sem resultado/última/pontos+motivos/sugestão e linhas por categoria/bairro. Modo demo com 21 buscas fictícias marcadas (4 prioridades visíveis: gerador silencioso, telemovel samsung em Viana, corte no Cazenga, sapatilhas; 2 grupos raros ocultos por privacidade); chave do estado demo subiu para v2. Build Next OK (7 rotas, /estatisticas 1,38 kB), smoke HTTP 200 em `/` e `/estatisticas` (conteúdo renderiza no cliente, como o resto do admin; secção confirmada no bundle).
- **Suite raiz: 107/107** (97 anteriores + 10 de procura: agrupamento/sinónimos, limiar de privacidade, dados pessoais fora da saída, exclusão de buscas com resultados, ranking, agregados, farmácia, normalização, vazios/inválidos, opções).
- Por provar/bloqueios (honesto): com dados reais depende de `search_history` populado (buscas reais registadas pela app/Worker) + publishable/anon key e login admin para ler via REST — hoje só provado com dados fictícios demo e testes. Bairro/categoria são inferidos da frase (sem coluna própria); se um dia a app registar bairro, o package já aceita campo `bairro` na linha. Sem migração nova nem nada aplicado no Supabase; sem commit/push (pendente de Samuel); Cloudflare continua bloqueado pelo e-mail por verificar.

## Atualização 2026-12-22 (leitura real Supabase + Cloudflare)
- **Publishable key configurada** (pública por desenho, RLS protege): `apps/web/.env`, `apps/admin/.env.local`, `apps/dono/.env.local` (fora do git) e `.env.example` com URL+publishable. Nenhuma secret/service_role usada ou guardada.
- **Leitura real provada via REST com publishable**: businesses HTTP 200 (3 negócios de exemplo aprovados+ativos), products HTTP 200 (7 produtos, arroz 1 kg 750 KZ), categories HTTP 200 (3); `business_private` devolve `[]` (NIF/alvará não legíveis); `status=pendente` e `status!=ativo` devolvem `[]` (pendentes não aparecem publicamente); admins/search_history/need_cache `[]` para anon.
- **Frontend ligado a dados reais**: build Astro com variáveis lê Supabase (14 páginas, páginas dos 3 negócios reais da base); aviso "dados fictícios" continua visível enquanto todos os negócios forem `is_exemplo`; fallback exemplo marcado se a leitura falhar. E2E tornados determinísticos com catálogo de exemplo (build sem variáveis + marcador), suite raiz **107/107**.
- **Cloudflare Pages (pré-visualização temporária, noindex)**: projeto `produto-preview`, deployment testado HTTP 200 em https://produto-preview.pages.dev/ (+ /registar/ e /negocio/mercado-exemplo-sapu/). Plano gratuito, sem domínio.
- **Worker IA deployado**: https://catalogo-worker.samuel-empresa.workers.dev — `/api/saude` HTTP 200, `POST /api/busca-ia` HTTP 200 com resumo local (fonte local). **Sem secrets de IA**: as chaves do cofre (OpenRouter/Groq/Kafox/Upstash) não são injetáveis nos secrets da Cloudflare a partir daqui; `configurado` mostra tudo false. Para IA real: definir secrets no painel Cloudflare ou wrangler (ver apps/worker/README.md). ALLOWED_ORIGINS inclui o Pages de pré-visualização.
- **Admin/dono**: builds Next OK com URL+publishable (modo real); login real continua a precisar de utilizador Auth criado por Samuel (admin registado em `public.admins`; dono com `owner_id`).
- Pré-visualização antiga Supabase Edge Function continua HTTP 200; a do Pages é a principal agora.
- Por provar: login/CRUD reais admin/dono, IA real no Worker (secrets), voz em browser real, need_cache em produção (precisa secret no Worker), migração sinónimos 0004.
