-- PRODUTO — planos, subscrições, pagamentos, e-mails e papéis
-- (2026-12-28, bases Open SaaS adaptadas a Angola; ver
-- docs/open-saas-adaptacao.md e packages/planos + packages/emails).
--
-- NOTA: ficheiro apenas — NÃO aplicado remotamente nesta ronda.
-- Aplicar junto do lote pendente de aprovação de Samuel. Até lá, o
-- ecrã Planos do admin funciona em modo demo e, em modo real, mostra
-- o erro de tabela inexistente sem partir o resto do admin.
--
-- Desenho em resumo:
--  - A subscrição é do NEGÓCIO (destaque na busca), não do utilizador.
--  - Grátis é a base para sempre; pago compra destaque/IA, nunca o
--    direito de estar no catálogo. Preços pagos nascem NULL (por
--    decidir por Samuel no ecrã de planos) — nenhum preço inventado.
--  - Pagamento manual primeiro (Multicaixa Express/transferência com
--    referência, admin confirma num clique); GPO/referência/Stripe/
--    Polar entram depois como adaptadores sobre as mesmas tabelas.
--  - Público não lê subscrições/pagamentos/e-mails. Dono lê só os
--    seus. Admin gere. Moderador lê moderação/estatísticas, não toca
--    em dinheiro (ver papéis no fim).
--  - businesses.plano_atual/destaque_ate são a cópia rápida para a
--    busca pública ordenar destaque sem ler tabelas de pagamento;
--    quem os escreve é o trigger de sincronização (e o dono nunca,
--    protegido no trigger de moderação atualizado abaixo).

-- ---------- Planos ----------
create table if not exists public.plans (
  id text primary key,
  nome text not null,
  descricao text not null default '',
  -- NULL = preço por decidir; o admin define no ecrã, sem SQL.
  preco_mensal_kz numeric(14,2) check (preco_mensal_kz is null or preco_mensal_kz >= 0),
  periodo_dias integer check (periodo_dias is null or periodo_dias > 0),
  entitlements jsonb not null default '{}'::jsonb,
  ativo boolean not null default true,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.plans (id, nome, descricao, preco_mensal_kz, periodo_dias, entitlements, ordem)
values
  ('gratis', 'Grátis',
   'Estar no catálogo, aparecer na busca e receber contactos WhatsApp.',
   0, null,
   '{"maxProdutos":20,"maxFotos":5,"nivelDestaque":0,"seloDestaque":false,"iaPro":false,"iaMensagensMes":0}'::jsonb, 0),
  ('destaque', 'Destaque',
   'Anúncio: aparece à frente na busca da categoria/bairro, com selo.',
   null, 30,
   '{"maxProdutos":100,"maxFotos":30,"nivelDestaque":1,"seloDestaque":true,"iaPro":false,"iaMensagensMes":0}'::jsonb, 1),
  ('ia-pro', 'IA Pro',
   'Destaque máximo + assistente IA do dono (descrições, promoções, respostas).',
   null, 30,
   '{"maxProdutos":null,"maxFotos":null,"nivelDestaque":2,"seloDestaque":true,"iaPro":true,"iaMensagensMes":500}'::jsonb, 2)
on conflict (id) do nothing;

alter table public.plans enable row level security;
-- Preços/limites são informação comercial pública (página de preços
-- futura); escrita só admin.
drop policy if exists "leitura publica planos ativos" on public.plans;
create policy "leitura publica planos ativos" on public.plans
  for select to anon, authenticated using (ativo);
drop policy if exists "admin gere planos" on public.plans;
create policy "admin gere planos" on public.plans
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Negócio: cópia rápida do plano/destaque ----------
alter table public.businesses
  add column if not exists plano_atual text not null default 'gratis'
    references public.plans(id),
  add column if not exists destaque_ate timestamptz;

create index if not exists idx_businesses_destaque
  on public.businesses (plano_atual, destaque_ate) where ativo;

-- ---------- Subscrições ----------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  plan_id text not null references public.plans(id),
  estado text not null default 'pendente_pagamento'
    check (estado in ('pendente_pagamento', 'ativa', 'expirada', 'cancelada')),
  metodo_pagamento text not null default 'manual_multicaixa'
    check (metodo_pagamento in ('manual_transferencia', 'manual_multicaixa',
      'multicaixa_gpo', 'multicaixa_referencia', 'stripe', 'polar')),
  periodo_inicio timestamptz,
  periodo_fim timestamptz,
  -- Cancelou mas já pagou: mantém destaque até periodo_fim.
  cancela_no_fim boolean not null default false,
  -- Ids do provedor automático futuro (customer/subscription externos).
  provedor text,
  provedor_subscricao_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- No máximo uma ativa e uma pendente por negócio (renovação estende a
-- mesma subscrição com um pagamento novo, não cria outra ativa).
create unique index if not exists idx_subscriptions_uma_ativa
  on public.subscriptions (business_id) where estado = 'ativa';
create unique index if not exists idx_subscriptions_uma_pendente
  on public.subscriptions (business_id) where estado = 'pendente_pagamento';
create index if not exists idx_subscriptions_business
  on public.subscriptions (business_id, created_at desc);
create index if not exists idx_subscriptions_periodo_fim
  on public.subscriptions (periodo_fim) where estado = 'ativa';

alter table public.subscriptions enable row level security;
drop policy if exists "dono le as suas subscricoes" on public.subscriptions;
create policy "dono le as suas subscricoes" on public.subscriptions
  for select to authenticated
  using (exists (select 1 from public.businesses b
                 where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists "admin gere subscricoes" on public.subscriptions;
create policy "admin gere subscricoes" on public.subscriptions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Sem insert/update do dono via API: criar subscrição/pagamento com
-- valor e referência corretos é trabalho do servidor (Worker com
-- service_role) ou do admin — o cliente nunca define o próprio preço
-- nem se ativa sozinho. Público: nenhuma política, não lê nada.

-- ---------- Pagamentos ----------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid references public.subscriptions(id) on delete set null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  valor_kz numeric(14,2) not null check (valor_kz > 0),
  moeda text not null default 'AOA',
  metodo text not null
    check (metodo in ('manual_transferencia', 'manual_multicaixa',
      'multicaixa_gpo', 'multicaixa_referencia', 'stripe', 'polar')),
  estado text not null default 'pendente'
    check (estado in ('pendente', 'confirmado', 'recusado', 'expirado', 'reembolsado')),
  -- Referência que o dono escreve na descrição (PROD-AAAAMMDD-XXXXXX).
  referencia text not null unique,
  -- Id externo do provedor/webhook: idempotência de eventos repetidos.
  provedor_id_externo text,
  expira_em timestamptz,
  confirmado_por uuid references auth.users(id) on delete set null,
  confirmado_em timestamptz,
  -- Notas visíveis também ao dono (lê os seus pagamentos): nada de
  -- dados sensíveis aqui.
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_payments_provedor_externo
  on public.payments (metodo, provedor_id_externo)
  where provedor_id_externo is not null;
create index if not exists idx_payments_business
  on public.payments (business_id, created_at desc);
create index if not exists idx_payments_pendentes
  on public.payments (created_at) where estado = 'pendente';

alter table public.payments enable row level security;
drop policy if exists "dono le os seus pagamentos" on public.payments;
create policy "dono le os seus pagamentos" on public.payments
  for select to authenticated
  using (exists (select 1 from public.businesses b
                 where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists "admin gere pagamentos" on public.payments;
create policy "admin gere pagamentos" on public.payments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- E-mails transacionais (outbox) ----------
-- A mensagem nasce com o facto que a causou; um job/worker envia com
-- retry/backoff (packages/emails). Sem provedor pago por agora.
create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('boas_vindas_dono', 'negocio_aprovado',
    'negocio_recusado', 'pagamento_pendente', 'pagamento_confirmado',
    'subscricao_a_expirar')),
  destinatario text not null,
  business_id uuid references public.businesses(id) on delete set null,
  assunto text not null,
  corpo_texto text not null,
  corpo_html text not null,
  estado text not null default 'pendente'
    check (estado in ('pendente', 'enviado', 'falhado')),
  tentativas integer not null default 0 check (tentativas >= 0),
  proxima_tentativa_em timestamptz not null default now(),
  enviado_em timestamptz,
  ultimo_erro text,
  id_externo text,
  -- Um facto = um e-mail, mesmo com retries/repetições.
  chave_idempotencia text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_outbox_fila
  on public.email_outbox (proxima_tentativa_em) where estado = 'pendente';

alter table public.email_outbox enable row level security;
-- Admin vê/gere a fila no ecrã de e-mails; o envio em si é do
-- job/worker com service_role. Dono/público não leem (tem e-mails).
drop policy if exists "admin gere fila emails" on public.email_outbox;
create policy "admin gere fila emails" on public.email_outbox
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Papéis: admin / moderador (dono é implícito) ----------
-- Compatível com o existente: public.admins continua a valer e
-- is_admin() passa a ler das duas fontes. Dono não é linha aqui:
-- é businesses.owner_id = auth.uid() (RLS de 0001/0002).
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('admin', 'moderador')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
-- Sem políticas: ninguém lê/escreve papéis via API (como admins);
-- gerir papéis é service_role/SQL editor até haver RPC de admin.

insert into public.user_roles (user_id, papel)
select user_id, 'admin' from public.admins
on conflict (user_id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
      or exists (select 1 from public.user_roles
                 where user_id = auth.uid() and papel = 'admin')
$$;

create or replace function public.is_moderador()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
      or exists (select 1 from public.user_roles
                 where user_id = auth.uid() and papel = 'moderador')
$$;

-- Moderador lê a fila de moderação e estatísticas; não escreve nem
-- vê dinheiro. (Aprovar/recusar por moderador exige privilégios por
-- coluna ou RPC para não poder editar o negócio todo — fica para
-- depois, registado em docs/open-saas-adaptacao.md.)
drop policy if exists "moderador le negocios" on public.businesses;
create policy "moderador le negocios" on public.businesses
  for select to authenticated using (public.is_moderador());
drop policy if exists "moderador le produtos" on public.products;
create policy "moderador le produtos" on public.products
  for select to authenticated using (public.is_moderador());
drop policy if exists "moderador le dados privados" on public.business_private;
create policy "moderador le dados privados" on public.business_private
  for select to authenticated using (public.is_moderador());
drop policy if exists "moderador le historico buscas" on public.search_history;
create policy "moderador le historico buscas" on public.search_history
  for select to authenticated using (public.is_moderador());

-- ---------- Proteção: dono nunca mexe no próprio plano ----------
-- Mesma função de 0002/0003, agora também a guardar plano_atual e
-- destaque_ate (só admin/servidor/trigger de sincronização).
create or replace function public.proteger_moderacao()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new; -- service_role / SQL editor
  end if;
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
    new.plano_atual := 'gratis';
    new.destaque_ate := null;
  else
    new.status := old.status;
    new.moderado_por := old.moderado_por;
    new.moderado_em := old.moderado_em;
    new.motivo_recusa := old.motivo_recusa;
    new.plano_atual := old.plano_atual;
    new.destaque_ate := old.destaque_ate;
    if new.status <> 'ativo' then new.ativo := false; end if;
  end if;
  return new;
end $$;

-- ---------- Sincronização subscrição -> negócio ----------
-- Recalcula plano_atual/destaque_ate a partir da melhor subscrição
-- com acesso (ativa dentro do período, ou cancelada no fim ainda
-- dentro do período). Sem acesso pago: volta a grátis.
create or replace function public.sincronizar_plano_negocio(p_business_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_plano text;
  v_fim timestamptz;
  v_destaque integer;
begin
  select s.plan_id, s.periodo_fim,
         coalesce((p.entitlements->>'nivelDestaque')::integer, 0)
    into v_plano, v_fim, v_destaque
    from public.subscriptions s
    join public.plans p on p.id = s.plan_id
   where s.business_id = p_business_id
     and s.plan_id <> 'gratis'
     and (s.estado = 'ativa' or (s.estado = 'cancelada' and s.cancela_no_fim))
     and (s.periodo_fim is null or s.periodo_fim > now())
   order by coalesce((p.entitlements->>'nivelDestaque')::integer, 0) desc,
            s.periodo_fim desc nulls last
   limit 1;

  update public.businesses
     set plano_atual = coalesce(v_plano, 'gratis'),
         destaque_ate = case when coalesce(v_destaque, 0) > 0 then v_fim else null end,
         updated_at = now()
   where id = p_business_id;
end $$;

create or replace function public.trg_sincronizar_plano()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.sincronizar_plano_negocio(new.business_id);
  return new;
end $$;

drop trigger if exists trg_sincronizar_plano on public.subscriptions;
create trigger trg_sincronizar_plano
  after insert or update of estado, plan_id, periodo_fim, cancela_no_fim
  on public.subscriptions
  for each row execute function public.trg_sincronizar_plano();

-- Job futuro (pg_cron ou Worker cron, decisão de Samuel): expirar
-- subscrições/pagamentos e avisar por e-mail 7 dias antes. A lógica
-- pura já existe em packages/planos (estadoEfetivo/aExpirarEm) e a
-- busca deve usar estado efetivo pelas datas, não só a coluna.

-- updated_at automático nas tabelas novas.
create or replace function public.tocar_updated_at()
returns trigger
language plpgsql
as $$ begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_plans_updated on public.plans;
create trigger trg_plans_updated before update on public.plans
  for each row execute function public.tocar_updated_at();
drop trigger if exists trg_subscriptions_updated on public.subscriptions;
create trigger trg_subscriptions_updated before update on public.subscriptions
  for each row execute function public.tocar_updated_at();
drop trigger if exists trg_payments_updated on public.payments;
create trigger trg_payments_updated before update on public.payments
  for each row execute function public.tocar_updated_at();
