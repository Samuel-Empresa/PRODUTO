-- PRODUTO — município do negócio (2026-12-24)
--
-- O registo sempre pediu e validou o município (obrigatório, lista de
-- Luanda em packages/registo), mas a tabela não tinha a coluna e o
-- payload de criação deitava-o fora: a busca pública por zona/município
-- (apps/web já lê businesses.municipio) nunca encontrava negócios
-- reais, só os de exemplo do JSON local.
--
-- Só ficheiro por agora: aplicar junto com a 0005 no lote pendente de
-- aprovação de Samuel. Negócios já existentes ficam com municipio null
-- até o dono o indicar na área do dono; a web não inventa município.
alter table public.businesses
  add column if not exists municipio text;

create index if not exists idx_businesses_municipio
  on public.businesses (municipio) where ativo;
