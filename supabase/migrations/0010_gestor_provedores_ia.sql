-- 0010: gestor de provedores de IA (nós somos o provedor da app web).
-- APLICADA em 2026-12-28 com aprovação de Samuel, em lote com a 0009.
-- Verificado: tabelas criadas com RLS, seed de 10 registos, leitura
-- pública (anon) sem linhas visíveis. O Worker lê a configuração daqui
-- (fonteConfiguracao=supabase em /api/saude) e regista eventos.
--
-- Desenho (aprendido do FreeLLMAPI, sem depender dele — ver
-- docs/gestor-provedores.md):
--  - ai_providers: registo/configuração gerido no Payload (prioridade,
--    modelo, ativo, timeout, atraso de corrida, quota diária conhecida).
--    NUNCA guarda chaves: só o NOME da variável onde a chave vive no
--    Worker (env/secret). O endereço do provedor também não vem daqui —
--    está fixo no código do Worker por slug conhecido, para uma linha
--    adulterada nunca desviar chaves para outro sítio.
--  - ai_provider_events: contabilidade de uso por tentativa (provedor,
--    função, sucesso/falha, estado HTTP, latência). SEM perguntas,
--    respostas, fotos, dados pessoais ou chaves.
--  - RLS fechada ao público: anon/authenticated não leem nem escrevem;
--    só admin (is_admin() de 0002) lê/gere e a service_role do Worker
--    (que ignora RLS) lê configuração e regista eventos.

create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  -- Slug conhecido do Worker (groq, kafox, openrouter, cerebras,
  -- mistral, cloudflare, upstash). Slug desconhecido é ignorado pelo
  -- Worker — adicionar provedor novo exige definição no código primeiro.
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  nome text not null,
  funcao text not null check (funcao in ('texto', 'visao', 'embeddings')),
  modelo text,
  prioridade integer not null default 100 check (prioridade >= 0),
  ativo boolean not null default true,
  timeout_ms integer not null default 12000
    check (timeout_ms between 1000 and 60000),
  atraso_corrida_ms integer not null default 3000
    check (atraso_corrida_ms between 0 and 30000),
  -- Quota gratuita conhecida em pedidos/dia; NULL = desconhecida
  -- (não inventamos limites: só se salta provedor com quota conhecida
  -- e contabilidade do dia a mostrá-la esgotada).
  quota_diaria integer check (quota_diaria is null or quota_diaria > 0),
  -- Nome da variável da chave no Worker. NUNCA o valor da chave.
  variavel_chave text check (
    variavel_chave is null or variavel_chave ~ '^[A-Z][A-Z0-9_]{2,60}$'
  ),
  notas text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (slug, funcao)
);

create index if not exists idx_ai_providers_rota
  on public.ai_providers (funcao, ativo, prioridade);

alter table public.ai_providers enable row level security;
drop policy if exists "admin gere provedores ia" on public.ai_providers;
create policy "admin gere provedores ia"
  on public.ai_providers
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- Sem política para anon: configuração de provedores não é pública.

create table if not exists public.ai_provider_events (
  id uuid primary key default gen_random_uuid(),
  provedor text not null check (provedor ~ '^[a-z0-9-]{2,40}$'),
  funcao text not null check (funcao in ('texto', 'visao', 'embeddings')),
  modelo text,
  sucesso boolean not null,
  estado_http integer check (estado_http is null or estado_http between 100 and 599),
  -- timeout | rede | vazio | cancelado_apos_vitoria | http_429 | http_5xx | outro
  erro_tipo text,
  latencia_ms integer check (latencia_ms is null or latencia_ms >= 0),
  criado_em timestamptz not null default now()
);

create index if not exists idx_ai_provider_events_dia
  on public.ai_provider_events (criado_em desc, provedor, funcao);

alter table public.ai_provider_events enable row level security;
drop policy if exists "admin le eventos provedores ia" on public.ai_provider_events;
create policy "admin le eventos provedores ia"
  on public.ai_provider_events
  for select to authenticated
  using (public.is_admin());
-- Escrita só pela service_role do Worker (ignora RLS); sem política de
-- escrita para authenticated/anon de propósito.

-- Seed: ordem decidida com Samuel (Groq -> Kafox -> OpenRouter, corrida
-- com atraso de 3 s). Modelos NULL = o Worker usa o modelo do env/defeito
-- do código; preencher aqui passa a mandar sobre o env.
-- Quotas: só a conhecida (OpenRouter :free = 50 pedidos/dia, registado
-- 2026-12-21). Groq/Kafox ficam NULL até confirmarmos limites em
-- pedidos/dia (Kafox anuncia tokens/dia, não pedidos).
insert into public.ai_providers
  (slug, nome, funcao, modelo, prioridade, ativo, timeout_ms, atraso_corrida_ms, quota_diaria, variavel_chave, notas)
values
  ('groq', 'Groq', 'texto', null, 10, true, 12000, 3000, null, 'GROQ_API_KEY', 'Primeiro: rápido no teste ao vivo de 2026-12-28.'),
  ('kafox', 'Kafox', 'texto', null, 20, true, 12000, 3000, null, 'KAFOX_API_KEY', 'Segundo. Quota anunciada em tokens/dia, não pedidos.'),
  ('openrouter', 'OpenRouter', 'texto', null, 30, true, 12000, 3000, 50, 'OPENROUTER_API_KEY', 'Reserva: modelos :free, 50 pedidos/dia conhecidos.'),
  ('groq', 'Groq', 'visao', null, 10, true, 15000, 3000, null, 'GROQ_API_KEY', 'Foto-busca, provado ao vivo 2026-12-28.'),
  ('kafox', 'Kafox', 'visao', null, 20, true, 15000, 3000, null, 'KAFOX_API_KEY', 'Foto-busca, reserva.'),
  ('openrouter', 'OpenRouter', 'visao', null, 30, true, 15000, 3000, 50, 'OPENROUTER_API_KEY', 'Foto-busca, última reserva (:free).'),
  ('upstash', 'Upstash Vector', 'embeddings', 'BGE_M3', 10, true, 12000, 0, null, 'UPSTASH_VECTOR_REST_TOKEN', 'Busca por significado; registo para visibilidade, rota própria.'),
  -- Candidatos futuros (aprendido do catálogo FreeLLMAPI): desativados,
  -- sem chave ainda. Ativar só depois de criar conta e pôr a chave no
  -- Worker — nunca no painel.
  ('cerebras', 'Cerebras', 'texto', null, 40, false, 12000, 3000, null, 'CEREBRAS_API_KEY', 'Sem chave ainda.'),
  ('mistral', 'Mistral', 'texto', null, 50, false, 12000, 3000, null, 'MISTRAL_API_KEY', 'Sem chave ainda.'),
  ('cloudflare', 'Cloudflare Workers AI', 'texto', null, 60, false, 12000, 3000, null, 'CLOUDFLARE_AI_API_TOKEN', 'Sem chave ainda; precisa também de CLOUDFLARE_ACCOUNT_ID no Worker.')
on conflict (slug, funcao) do nothing;
