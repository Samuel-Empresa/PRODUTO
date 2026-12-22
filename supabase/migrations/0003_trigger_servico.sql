-- PRODUTO — correção ao trigger de moderação (2026-12-21)
-- Inserts/updates sem utilizador autenticado (service_role, SQL editor,
-- seed) não são forçados a 'pendente'; a proteção é para donos via API.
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
  else
    new.status := old.status;
    new.moderado_por := old.moderado_por;
    new.moderado_em := old.moderado_em;
    new.motivo_recusa := old.motivo_recusa;
    if new.status <> 'ativo' then new.ativo := false; end if;
  end if;
  return new;
end $$;
