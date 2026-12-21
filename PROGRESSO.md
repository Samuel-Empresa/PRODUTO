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
