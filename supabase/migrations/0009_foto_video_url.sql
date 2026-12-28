-- 0009: foto e vídeo reais do negócio/produto (Payload -> Supabase).
-- APLICADA em 2026-12-28 com aprovação de Samuel, em lote com a 0010.
-- Colunas verificadas no Supabase real (businesses.foto_url/video_url,
-- products.foto_url). Fotos/vídeos reais passam a poder vir do Payload.
alter table public.businesses add column if not exists foto_url text;
alter table public.businesses add column if not exists video_url text;
alter table public.products add column if not exists foto_url text;
