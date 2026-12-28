# Plataforma — resumo para quando voltares (26 dez 2026)

Samuel, enquanto estiveste offline continuei dentro da autonomia que deste
(planos gratuitos, sem gastos, sem lançamento público, sem contactar ninguém).
Este resumo junta tudo num só sítio, para não teres de ler mensagem a mensagem.

## O que está no ar (pré-visualização, não é lançamento)
- Plataforma: https://produto-preview.pages.dev/ — 3 negócios de exemplo
  marcados fictícios, ligados aos dados reais do Supabase, IA real a responder.
- Admin: https://produto-admin-preview.pages.dev/
- Área do dono: https://produto-dono-preview.pages.dev/
São endereços gratuitos `pages.dev` da Cloudflare, sem domínio próprio.

## O que ficou pronto localmente desde 22 dez (testado, ainda não no preview)
Auditoria completa aos campos do negócio e do produto, um a um — fechada.
Corrigi todos os casos em que o dono preenchia algo e o cliente nunca via:
1. Botão Partilhar na página do negócio (sem telefone/NIF).
2. Horário legível + selo “Aberto agora / Fechado”, hora de Luanda.
3. Entrega, garantia e promoção (com prazo) na página pública.
4. Stock: selo “Em stock / Esgotado”; esgotado não ganha o “mais barato”.
5. Município guardado no registo; busca por zona funciona com negócios reais.
6. Telefone alternativo com botão “Ligar” quando não há WhatsApp.
7. Endereço/rua indicado pelo dono, usado na localização.
8. Localização no mapa pelo dono (cola o link do Google Maps).
9. Termos, livro de reclamações e condições de cada produto.
NIF e alvará continuam privados, como deve ser.
Testes: suite 118/118, web 52/52, builds limpos. Registo em `PROGRESSO.md`.

## O lote pendente (uma só aprovação tua faz tudo)
Por esta ordem, para nada partir:
1. Aplicar migrações 0005 (métricas do dono), 0006 (município), 0007 (endereço).
2. Redeploy das pré-visualizações (plataforma, admin, área do dono).
3. Push para o GitHub (`Samuel-Empresa/PRODUTO`).
Depois disso provo ao vivo: busca por zona, selos de stock/horário e métricas.

## Decisões e passos que são teus (sem pressa, um de cada vez)
- Aprovar o lote acima (ou dizer para continuar outra parte).
- Converter as variáveis do Worker de texto simples para o tipo Secret
  (guia em `docs/guia-secrets-cloudflare.md`); regenerar a secret do Supabase
  que foi colada no chat — nunca foi usada nem guardada.
- Criar o utilizador admin/dono para login real.
- Nome final e domínio (Vitralia é só candidato; PRODUTO continua temporário).
- Tornar o repositório GitHub privado (hoje está público).
