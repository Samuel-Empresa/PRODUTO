# PRODUTO (nome temporário)

Plataforma de Catálogo e Busca Conversacional para Negócios Locais em Luanda.
Utilizador pergunta por texto/voz; motor híbrido (Minisearch + Upstash Vector + IA)
sugere negócios em cards; contacto por WhatsApp. Gratuito para utilizadores e negócios.

## Estrutura
- `apps/web/` — frontend Astro (Cloudflare Pages)
- `apps/worker/` — Cloudflare Worker proxy de IA/vetorial (chaves só aqui)
- `packages/busca/` — extração de intenção e ranking, com testes
- `supabase/` — migrações e seed de exemplo (fictício, marcado)
- `PROGRESSO.md` — estado, decisões, bloqueios, próximos passos

## Stack (planos gratuitos)
Astro · Supabase Postgres (fonte de verdade, RLS) · Minisearch no browser ·
Upstash Vector (BGE_M3) · Cloudflare Workers/Pages · IA OpenRouter→Groq→Kafox.

Documentação original em `~/workspace/user/files/` (11 ficheiros v1.0).
