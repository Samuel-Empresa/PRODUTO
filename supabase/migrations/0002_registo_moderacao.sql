-- PRODUTO — registo com moderação (2026-12-21)
-- Fluxo: registo nasce 'pendente' (invisível publicamente) → admin aprova
-- ('ativo') ou recusa ('recusado'); 'ativo' pode ser 'suspenso'.
-- Admin = utilizador em public.admins (só service_role/SQL editor gere).
-- Dono autenticado cria/edita o seu negócio mas NÃO muda o estado
-- (trigger força 'pendente' na criação e bloqueia mudança de estado).

alter table public.businesses
  add column if not exists status text not null default 'pendente'
    check (status in ('pendente', 'ativo', 'recusado', 'suspenso')),
  add column if not exists moderado_por uuid references auth.users(id) on delete set null,
  add column if not exists moderado_em timestamptz,
  add column if not exists motivo_recusa text;

-- Registos existentes (seed fictício ativo) ficam aprovados.
update public.businesses
  set status = case when ativo then 'ativo' else 'suspenso' end;

create index if not exists idx_businesses_status on public.businesses (status);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- Sem políticas: ninguém lê/escreve via API; só service_role/SQL editor.

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

-- Trigger: dono não se auto-aprova nem mexe na moderação.
create or replace function public.proteger_moderacao()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if public.is_admin() then
    if tg_op = 'UPDATE' and new.status is distinct from old.status then
      new.moderado_por := auth.uid();
      new.moderado_em := now();
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pendente';
    new.ativo := false;
    new.moderado_por := null;
    new.moderado_em := null;
    new.motivo_recusa := null;
  else
    new.status := old.status;
    new.moderado_por := old.moderado_por;
    new.moderado_em := old.moderado_em;
    new.motivo_recusa := old.motivo_recusa;
    -- 'ativo' público só existe com status aprovado
    if new.status <> 'ativo' then new.ativo := false; end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_proteger_moderacao on public.businesses;
create trigger trg_proteger_moderacao
  before insert or update on public.businesses
  for each row execute function public.proteger_moderacao();

-- RLS businesses: público só vê aprovado+ativo; dono vê o seu; admin vê tudo.
drop policy if exists "leitura publica negocios ativos" on public.businesses;
create policy "leitura publica negocios aprovados" on public.businesses
  for select to anon, authenticated using (ativo and status = 'ativo');
create policy "dono le o seu negocio" on public.businesses
  for select to authenticated using (owner_id = auth.uid());
create policy "admin gere negocios" on public.businesses
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- "dono gere negocio" (0001) mantém-se: criar/editar o seu.

-- RLS products: público só vê produtos de negócio aprovado+ativo.
drop policy if exists "leitura publica produtos ativos" on public.products;
create policy "leitura publica produtos aprovados" on public.products
  for select to anon, authenticated
  using (ativo and exists (
    select 1 from public.businesses b
    where b.id = business_id and b.ativo and b.status = 'ativo'));
create policy "admin gere produtos" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- "dono gere produtos" (0001) mantém-se.

-- Categorias: leitura pública (0001); escrita só admin.
create policy "admin gere categorias" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Dados privados (NIF/alvará): dono (0001) + admin para moderação.
create policy "admin le dados privados" on public.business_private
  for select to authenticated using (public.is_admin());

-- Estatísticas de busca: admin lê; registo de consulta pela app/Worker
-- (anon/authenticated, consulta curta). Sem dados pessoais na tabela.
alter table public.search_history
  add constraint search_history_query_curta check (char_length(query) <= 200);
create policy "admin le historico buscas" on public.search_history
  for select to authenticated using (public.is_admin());
create policy "registar consulta" on public.search_history
  for insert to anon, authenticated with check (char_length(query) <= 200);
