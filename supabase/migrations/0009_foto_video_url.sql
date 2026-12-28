-- 0009: foto e vídeo reais do negócio/produto (Payload -> Supabase).
-- NÃO APLICADA (2026-12-28): aguarda aprovação de Samuel. Até lá o
-- sync retira estas colunas do envio real (COLUNAS_EM_FALTA) e a web
-- usa ilustração CSS / aba Vídeos vazia honesta.
alter table public.businesses add column if not exists foto_url text;
alter table public.businesses add column if not exists video_url text;
alter table public.products add column if not exists foto_url text;
