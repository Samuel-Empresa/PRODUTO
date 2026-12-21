-- PRODUTO MVP — esquema inicial (2026-12-21)
-- Dados fiscais sensíveis (NIF, alvará) ficam em business_private, sem leitura pública.
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  slug text unique not null,
  name text not null,
  description text,
  category_id uuid references public.categories(id),
  bairro text, cidade text not null default 'Luanda',
  latitude double precision, longitude double precision,
  horario jsonb not null default '{}'::jsonb,
  whatsapp text, telefone text,
  condicoes_entrega text, condicoes_garantia text, promocao text,
  promocao_ate timestamptz,
  termos_url text, livro_reclamacoes_url text,
  is_exemplo boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_private (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  nif text, alvara text, info_fiscal jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid references public.categories(id),
  tipo text not null default 'produto' check (tipo in ('produto','servico')),
  name text not null, description text,
  price_kz numeric(14,2) check (price_kz is null or price_kz >= 0),
  stock integer check (stock is null or stock >= 0),
  unidade text, condicoes text,
  is_exemplo boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.synonyms (
  id uuid primary key default gen_random_uuid(),
  term text not null, canonical text not null,
  unique (term, canonical)
);

create table public.need_cache (
  id uuid primary key default gen_random_uuid(),
  need_key text unique not null,
  resposta jsonb not null,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create table public.search_history (
  id uuid primary key default gen_random_uuid(),
  query text not null, resultados integer not null default 0,
  created_at timestamptz not null default now()
);

create index idx_businesses_bairro on public.businesses (bairro) where ativo;
create index idx_businesses_category on public.businesses (category_id) where ativo;
create index idx_products_business on public.products (business_id) where ativo;
create index idx_products_price on public.products (price_kz) where ativo;
create index idx_products_name_trgm on public.products using gin (name gin_trgm_ops);
create index idx_search_history_created on public.search_history (created_at desc);

alter table public.categories enable row level security;
alter table public.businesses enable row level security;
alter table public.business_private enable row level security;
alter table public.products enable row level security;
alter table public.synonyms enable row level security;
alter table public.need_cache enable row level security;
alter table public.search_history enable row level security;

create policy "leitura publica categorias" on public.categories for select to anon, authenticated using (true);
create policy "leitura publica negocios ativos" on public.businesses for select to anon, authenticated using (ativo);
create policy "leitura publica produtos ativos" on public.products for select to anon, authenticated using (ativo);
create policy "leitura publica sinonimos" on public.synonyms for select to anon, authenticated using (true);
-- business_private, need_cache, search_history: sem leitura pública (só service_role/dono)
create policy "dono le dados privados" on public.business_private for select to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
create policy "dono gere negocio" on public.businesses for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "dono gere produtos" on public.products for all to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
create policy "dono gere dados privados" on public.business_private for all to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
