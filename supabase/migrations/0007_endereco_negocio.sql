-- PRODUTO — endereço do negócio (2026-12-25)
--
-- A página pública sempre mostrou "Endereço:" e o JSON-LD sempre usou
-- streetAddress (apps/web lê businesses.endereco), e os negócios de
-- exemplo do JSON local têm rua — mas a tabela não tinha a coluna e a
-- área do dono não tinha o campo: um negócio real nunca podia mostrar
-- a rua, e o botão de localização só pesquisava nome+bairro no mapa.
--
-- Só ficheiro por agora: aplicar junto com a 0005/0006 no lote pendente
-- de aprovação de Samuel. Negócios já existentes ficam com endereco
-- null até o dono o indicar na área do dono; a web não inventa rua.
alter table public.businesses
  add column if not exists endereco text;
