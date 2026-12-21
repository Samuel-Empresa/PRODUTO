-- Seed de EXEMPLO (negócios fictícios, is_exemplo=true) — nunca apresentar como reais.
insert into public.categories (slug,name) values
 ('alimentar','Alimentar'),('beleza','Beleza e barbearia'),('telemoveis','Telemóveis e acessórios')
on conflict (slug) do nothing;

insert into public.businesses (slug,name,description,category_id,bairro,latitude,longitude,horario,whatsapp,condicoes_entrega,is_exemplo)
select 'mercado-exemplo-sapu','Mercado Exemplo do Sapú (fictício)','Loja de exemplo para testar a busca.',id,'Sapú',-8.92,13.28,'{"seg_sab":"07:00-20:00"}','244900000001','Entrega no bairro no mesmo dia.',true
from public.categories where slug='alimentar'
on conflict (slug) do nothing;

insert into public.businesses (slug,name,description,category_id,bairro,latitude,longitude,horario,whatsapp,is_exemplo)
select 'barbearia-exemplo-kk','Barbearia Exemplo Kilamba Kiaxi (fictícia)','Barbearia de exemplo para testar a busca.',id,'Kilamba Kiaxi',-8.93,13.29,'{"seg_sab":"08:00-21:00"}','244900000002',true
from public.categories where slug='beleza'
on conflict (slug) do nothing;

insert into public.businesses (slug,name,description,category_id,bairro,latitude,longitude,horario,whatsapp,condicoes_garantia,is_exemplo)
select 'telemoveis-exemplo-viana','Telemóveis Exemplo Viana (fictício)','Loja de telemóveis de exemplo para testar a busca.',id,'Viana',-8.90,13.37,'{"seg_sab":"08:00-19:00"}','244900000003','Garantia de 6 meses nos usados.',true
from public.categories where slug='telemoveis'
on conflict (slug) do nothing;

insert into public.products (business_id,tipo,name,description,price_kz,stock,unidade,is_exemplo)
select id,'produto','Arroz 1 kg','Arroz branco, saco de 1 kilo.',750,120,'kg',true from public.businesses where slug='mercado-exemplo-sapu'
union all select id,'produto','Arroz 5 kg','Arroz branco, saco de 5 kilos.',3400,40,'saco',true from public.businesses where slug='mercado-exemplo-sapu'
union all select id,'produto','Óleo alimentar 1 L','Óleo de soja 1 litro.',1800,60,'litro',true from public.businesses where slug='mercado-exemplo-sapu'
union all select id,'servico','Corte de cabelo','Corte simples com acabamento.',1500,null,'serviço',true from public.businesses where slug='barbearia-exemplo-kk'
union all select id,'servico','Corte + barba','Corte e barba completa.',2500,null,'serviço',true from public.businesses where slug='barbearia-exemplo-kk'
union all select id,'produto','Samsung Galaxy S20 usado','Telemóvel Samsung S20 em bom estado.',145000,3,'unidade',true from public.businesses where slug='telemoveis-exemplo-viana'
union all select id,'produto','Samsung Galaxy A14','Telemóvel semelhante ao S20, mais barato.',98000,8,'unidade',true from public.businesses where slug='telemoveis-exemplo-viana';

insert into public.synonyms (term,canonical) values
 ('celular','telemóvel'),('telefone','telemóvel'),('kilo','kg'),('quilo','kg'),('barbeiro','barbearia')
on conflict do nothing;
