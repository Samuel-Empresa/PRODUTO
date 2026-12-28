-- 0011: contas da assistente Samantha (perfil + uso) — ligação
-- app instalada <-> plataforma (baixar, instalar e conversar, sem
-- chaves para a pessoa; conta ChatGPT/Gemini própria é opcional e
-- não vive aqui).
--
-- ✅ APLICADA em 2026-12-28 no Supabase real (projeto Produto) com
-- aprovação de Samuel em lote (migração + deploy do Worker + chave
-- pública no build). Verificado: tabelas criadas com RLS ativa,
-- 5 políticas e os dois triggers presentes.
--
-- Desenho:
--  - assistant_profiles: um perfil por utilizador do Supabase Auth,
--    criado automaticamente por trigger em auth.users (e backfill de
--    quem já existe). Nome da assistente é variável por utilizador
--    (defeito Samantha); tom por lista branca; plano e quota diária
--    são geridos pela equipa — o utilizador NUNCA se aumenta a quota
--    nem o plano (trigger de proteção repõe os valores antigos,
--    mesmo padrão de proteger_moderacao em 0002/0008; optou-se por
--    trigger em vez de grants de coluna para o admin, que usa o
--    mesmo papel authenticated, continuar a gerir tudo via RLS).
--    quota_diaria NULL = vale o defeito do Worker (env, defeito 30).
--  - assistant_usage_events: contabilidade de uso do chat por
--    utilizador (provedor, modelo, sucesso, latência). SEM conteúdo
--    da conversa, SEM token, SEM dados pessoais além do user_id.
--    A quota diária conta os eventos com sucesso no dia de Luanda.
--  - RLS: utilizador lê o seu perfil e o seu uso, atualiza só
--    nome_assistente/tom do seu perfil; escrita de uso só
--    service_role (Worker, ignora RLS); admin gere perfis e lê uso
--    via public.is_admin() (0002/0008). Anon não vê nada.

create table if not exists public.assistant_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome_assistente text not null default 'Samantha'
    check (char_length(btrim(nome_assistente)) between 1 and 40),
  tom text not null default 'natural'
    check (tom in ('natural', 'direto', 'caloroso', 'formal', 'divertido', 'calmo')),
  plano text not null default 'gratis'
    check (plano in ('gratis', 'destaque', 'ia_pro')),
  -- NULL = defeito do Worker (ASSISTENTE_QUOTA_DIARIA_DEFEITO).
  quota_diaria integer check (
    quota_diaria is null or (quota_diaria > 0 and quota_diaria <= 100000)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assistant_profiles enable row level security;

drop policy if exists "utilizador le o seu perfil assistente" on public.assistant_profiles;
create policy "utilizador le o seu perfil assistente"
  on public.assistant_profiles
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "utilizador atualiza o seu perfil assistente" on public.assistant_profiles;
create policy "utilizador atualiza o seu perfil assistente"
  on public.assistant_profiles
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Sem insert/delete do utilizador: o perfil nasce no trigger de
-- auth.users (ou service_role/admin) e morre com a conta (cascade).

drop policy if exists "admin gere perfis assistente" on public.assistant_profiles;
create policy "admin gere perfis assistente"
  on public.assistant_profiles
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Grants: RLS decide as linhas; o trigger abaixo decide as colunas
-- que o utilizador pode mexer. Anon sem qualquer acesso.
revoke all on public.assistant_profiles from anon, authenticated;
grant select, insert, update, delete on public.assistant_profiles to authenticated;
grant all on public.assistant_profiles to service_role;

-- Proteção: utilizador comum só muda nome_assistente/tom.
-- auth.uid() null = service_role/SQL editor (Worker, Payload).
create or replace function public.proteger_perfil_assistente()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.updated_at := now();
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  new.user_id := old.user_id;
  new.plano := old.plano;
  new.quota_diaria := old.quota_diaria;
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists trg_proteger_perfil_assistente on public.assistant_profiles;
create trigger trg_proteger_perfil_assistente
  before update on public.assistant_profiles
  for each row execute function public.proteger_perfil_assistente();

create table if not exists public.assistant_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Slug do gestor de provedores (groq, kafox, openrouter...);
  -- NULL quando nenhum provedor respondeu (sucesso = false).
  provedor text check (provedor is null or provedor ~ '^[a-z0-9-]{2,40}$'),
  modelo text,
  sucesso boolean not null,
  latencia_ms integer check (latencia_ms is null or latencia_ms >= 0),
  criado_em timestamptz not null default now()
  -- Sem coluna de conteúdo de propósito: a conversa nunca é guardada.
);

create index if not exists idx_assistant_usage_user_dia
  on public.assistant_usage_events (user_id, criado_em desc);

alter table public.assistant_usage_events enable row level security;

drop policy if exists "utilizador le o seu uso assistente" on public.assistant_usage_events;
create policy "utilizador le o seu uso assistente"
  on public.assistant_usage_events
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "admin le uso assistente" on public.assistant_usage_events;
create policy "admin le uso assistente"
  on public.assistant_usage_events
  for select to authenticated
  using (public.is_admin());
-- Escrita só pela service_role do Worker (ignora RLS); sem política
-- de escrita para authenticated/anon de propósito — ninguém forja
-- nem apaga o próprio uso.

revoke all on public.assistant_usage_events from anon, authenticated;
grant select on public.assistant_usage_events to authenticated;
grant all on public.assistant_usage_events to service_role;

-- Perfil automático ao criar conta (security definer: quem se regista
-- ainda não tem sessão para inserir o próprio perfil, e nem deve —
-- assim nasce sempre gratis, sem quota própria).
create or replace function public.criar_perfil_assistente()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.assistant_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists trg_criar_perfil_assistente on auth.users;
create trigger trg_criar_perfil_assistente
  after insert on auth.users
  for each row execute function public.criar_perfil_assistente();

-- Backfill: contas que já existem ganham perfil com os defeitos.
insert into public.assistant_profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;
