-- PRODUTO — métricas simples para o dono do negócio (2026-12-22)
-- US-012/US-013: o dono vê quantas pessoas viram a página do negócio
-- ('visualizacao') e quantas tocaram em "Conversar WhatsApp"
-- ('whatsapp'), em totais e janelas de 7/30 dias.
--
-- PRIVACIDADE (o porquê deste desenho):
--  - Um evento é só {business_id, tipo, created_at}. NÃO há colunas de
--    IP, user-agent, cookie, identificador de pessoa/dispositivo nem
--    localização: não dá para saber QUEM clicou, só QUANTOS cliques e
--    visualizações houve. É contagem agregada, não rastreio.
--  - Por isso o insert pode ser público (anon): quem procura não tem
--    conta, e o evento não carrega nada pessoal. A política só aceita
--    eventos para negócios aprovados e ativos (status='ativo' and
--    ativo, o mesmo critério de leitura pública de 0002), para não se
--    inventarem métricas de negócios pendentes/recusados/inexistentes.
--  - A leitura é só do dono do negócio (owner_id = auth.uid()) e do
--    admin (is_admin() de 0002): nenhum dono vê as métricas de outro,
--    e o público não lê eventos nenhuns.
--  - Sem update/delete via API: evento registado não se altera nem se
--    apaga pelo cliente (limpeza/retenção, se um dia for precisa, é
--    trabalho de service_role/SQL editor, fora da API pública).
--  - Abuso (cliques repetidos a inflacionar) é possível como em
--    qualquer contador público sem identidade; aceitamos nesta fase
--    porque identificar pessoas para o impedir custaria a privacidade
--    que este desenho protege. Os números são indicativos para o dono,
--    não faturação.
--
-- NOTA: ficheiro apenas — NÃO aplicado remotamente nesta ronda.
-- Aplicar junto do lote pendente de aprovação de Samuel (redeploy do
-- preview principal + push). Até lá, o registo na app pública falha em
-- silêncio (fire-and-forget) e a área do dono mostra zeros/demo.

create table if not exists public.business_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  tipo text not null check (tipo in ('whatsapp', 'visualizacao')),
  created_at timestamptz not null default now()
);

-- Leitura do dono é sempre "os meus eventos recentes": negócio + data.
create index if not exists idx_business_events_business_created
  on public.business_events (business_id, created_at desc);

alter table public.business_events enable row level security;

-- Registo público de evento válido, só para negócio aprovado+ativo.
-- created_at fica o do servidor (default now()); o cliente não envia
-- data, para não poder forjar eventos no passado/futuro.
drop policy if exists "registar evento negocio" on public.business_events;
create policy "registar evento negocio" on public.business_events
  for insert to anon, authenticated
  with check (
    tipo in ('whatsapp', 'visualizacao')
    and exists (
      select 1 from public.businesses b
      where b.id = business_id and b.ativo and b.status = 'ativo'));

-- Leitura só do dono do negócio (espelho de "dono gere negocio", 0001).
drop policy if exists "dono le metricas do seu negocio" on public.business_events;
create policy "dono le metricas do seu negocio" on public.business_events
  for select to authenticated
  using (exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()));

-- Admin lê tudo (suporte/moderação), como nas outras tabelas (0002).
drop policy if exists "admin le metricas negocios" on public.business_events;
create policy "admin le metricas negocios" on public.business_events
  for select to authenticated
  using (public.is_admin());

-- Sem políticas de update/delete: ninguém altera nem apaga eventos
-- via API (nem dono, nem admin). service_role/SQL editor continua a
-- poder, fora da API pública.
