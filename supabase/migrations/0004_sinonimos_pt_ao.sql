-- Sinónimos PT-AO expandidos (2026-12-21) — espelho da tabela de grupos em
-- packages/busca/src/sinonimos.js (fonte da verdade no código; esta tabela
-- serve futuras procuras SQL/trigram). Canónico sem acentos, como no pacote.
-- NÃO aplicada ainda: aplicar via MCP/painel quando houver acesso; o código
-- não depende dela (sinónimos vivem no pacote partilhado).
insert into public.synonyms (term, canonical) values
 ('celular','telemovel'),('telefone','telemovel'),('smartphone','telemovel'),('fone','telemovel'),
 ('tela','ecra'),('display','ecra'),
 ('conserto','reparacao'),('arranjar','reparacao'),
 ('cantina','loja'),('mercearia','loja'),('mercado','loja'),('supermercado','loja'),('quiosque','loja'),('banca','loja'),
 ('barbeiro','barbearia'),('cabelo','corte'),
 ('cabeleireiro','beleza'),('unhas','beleza'),('trancas','beleza'),('salao','beleza'),
 ('padeiro','padaria'),('pastelaria','padaria'),
 ('medicamento','farmacia'),('remedio','farmacia'),
 ('comida','restaurante'),('almoco','restaurante'),
 ('esparguete','massa'),('macarrao','massa'),
 ('bidon','agua'),('garrafao','agua'),('botija','gas'),('fuba','farinha'),
 ('kilo','kg'),('quilo','kg'),('quilograma','kg'),('kz','kwanza'),
 ('candongueiro','taxi'),('kupapata','taxi'),('moto','mota'),
 ('automovel','carro'),('viatura','carro'),
 ('gasolina','combustivel'),('gasoleo','combustivel'),
 ('entrega','transporte'),('delivery','transporte'),
 ('camisola','roupa'),('tshirt','roupa'),('vestido','roupa'),
 ('tenis','sapatilhas'),('calcado','sapatilhas'),('sapato','sapatilhas'),('chinelo','sapatilhas'),
 ('aluguer','arrendamento'),('alugar','arrendamento'),('quarto','arrendamento'),('casa','arrendamento'),
 ('aula','explicacao'),('explicador','explicacao'),
 ('foto','fotografia'),('fotocopia','impressao'),('copia','impressao'),
 ('saldo','recarga'),('unitel','recarga'),('africell','recarga'),
 ('wifi','internet'),('dados','internet'),
 ('tpa','multicaixa'),('levantamento','multicaixa'),('atm','multicaixa'),
 ('cerveja','bebida'),('gasosa','bebida'),('refrigerante','bebida')
on conflict (term, canonical) do nothing;
