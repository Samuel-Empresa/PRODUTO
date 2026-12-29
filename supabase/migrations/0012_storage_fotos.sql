-- 0012: bucket de fotos do painel Payload no Supabase Storage.
-- NÃO APLICADA (ficheiro pronto; aplicar em lote com aprovação de Samuel).
-- Substitui o Cloudflare R2, que pede verificação por cartão/conta bancária.
--
-- Leitura pública controlada: bucket público = quem tem a URL da foto lê
-- (é o catálogo público). Escrita/apagar: só service_role (servidor do
-- painel no Render) — service_role ignora RLS, e não se criam políticas de
-- escrita para anon/authenticated, por isso ninguém de fora envia fotos.
-- O painel também cria o bucket no arranque se ele ainda não existir
-- (apps/cms-payload/src/lib/storage-supabase.ts); esta migração torna-o
-- declarativo e fixa limites/tipos mesmo se o bucket já tiver sido criado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produto-fotos', 'produto-fotos', true, 10485760, array['image/*'])
on conflict (id) do update
  set public = true,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/*'];

-- Leitura pública explícita dos objetos deste bucket (defesa em profundidade;
-- bucket público já serve por URL, isto cobre também a API autenticada/anon).
drop policy if exists "produto-fotos leitura publica" on storage.objects;
create policy "produto-fotos leitura publica"
  on storage.objects for select
  to public
  using (bucket_id = 'produto-fotos');

-- Sem políticas insert/update/delete para anon/authenticated de propósito:
-- só o servidor do painel (service_role) escreve e apaga fotos.
