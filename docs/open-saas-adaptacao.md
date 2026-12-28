# Open SaaS → bases da plataforma (adaptação Angola)

Data: 2026-12-28. Samuel corrigiu: a plataforma precisa das **bases**
do Open SaaS (e do Payload CMS, tratado por outro agente) para gerir
todo o backend **sem codificar** — ecrãs visuais em português simples.
O Open SaaS é o guia de como uma app web completa é feita; não
integramos o código dele (Wasp/Prisma duplicariam o nosso
Supabase/Next/Astro). Mapa completo em
`docs/mapa-app-completa-open-saas.md`.

Fontes: [repositório wasp-lang/open-saas](https://github.com/wasp-lang/open-saas)
(MIT), [documentação](https://docs.opensaas.sh/general/user-overview/),
[admin](https://docs.opensaas.sh/general/admin-dashboard/).

## O que o Open SaaS traz (estudo)

Template full-stack sobre o framework Wasp (React + Node + Prisma/
Postgres), organizado por funcionalidade (`src/auth`, `src/payment`,
`src/admin`, `src/analytics`, `src/file-upload`…):

- **Auth**: e-mail/senha com verificação + social (Google/GitHub/…),
  sessões e UI geradas pelo Wasp; o `User` guarda só dados da app.
- **Planos/pagamentos**: Stripe, Polar ou Lemon Squeezy (Paddle nas
  versões recentes). Planos por defeito hobby/pro (subscrição) +
  credits10 (compra única de créditos). O estado vive copiado no
  `User` (`subscriptionStatus` active/trialing/past_due/paused/
  canceled, `subscriptionPlan`, `currentPeriodEnd`,
  `cancelAtPeriodEnd`, `datePaid`, `credits`). Checkout hospedado no
  provedor; **webhooks** (`/payments-webhook`) sincronizam o estado —
  e como eventos podem chegar tarde/repetidos/fora de ordem, cada
  evento chama `syncUserSubscription`, que **relê a subscrição no
  provedor** em vez de confiar no payload. `hasActiveSubscription`
  decide que estados dão acesso.
- **Admin**: `/admin` só para `isAdmin` (papéis: admin/user), com
  analytics (receita, utilizadores pagantes, registos, page views) e
  tabela de utilizadores pesquisável/filtrável por e-mail, estado de
  pagamento e admin. `ADMIN_EMAILS` marca admins no registo.
- **E-mails**: SendGrid/Mailgun/SMTP via Wasp; o mesmo remetente serve
  verificação de e-mail, recuperação de senha e transacionais (ex.:
  avisar pagamento em atraso quando o estado muda para past_due).
- **Jobs/filas**: jobs recorrentes/fila do Wasp (pg-boss) definidos na
  spec; ex.: `calculateDailyStatsJob` de hora a hora alimenta o admin.
- **Uploads**: S3 com URLs pré-assinadas (browser envia direto ao
  bucket), página demo de ficheiros do utilizador.
- **Extras**: landing page, blog/docs Astro, analytics Plausible/GA,
  exemplo OpenAI com créditos, testes E2E Playwright, deploy de um
  comando (Railway/Fly).

## Adaptação a Angola e a esta plataforma

| Open SaaS | Aqui | Porquê |
|---|---|---|
| Wasp + Prisma + Postgres próprio | Supabase Auth/Postgres/RLS + Next (admin/dono) + Astro (web) + Worker Cloudflare | Já existe e funciona; trocar seria reescrever |
| Subscrição do utilizador | Subscrição do **negócio** | Um dono tem vários negócios; destaque é do negócio na busca |
| Stripe/Polar checkout + webhook | **Manual primeiro**: Multicaixa Express/transferência com referência, admin confirma num clique | Stripe não lista Angola para contas de empresa; donos locais pagam em Kz por Multicaixa |
| hobby/pro/credits | **grátis / destaque / ia-pro** | Catálogo gratuito para todos; pago = anúncio/destaque + IA do dono |
| `isAdmin` + user | **admin / moderador / dono** (dono implícito por `owner_id`) | Moderação precisa de ajuda sem acesso a dinheiro |
| SendGrid/Mailgun | Outbox + provedor injetável, modo log agora | Sem provedor pago nem domínio ainda |
| Jobs pg-boss | Worker cron / pg_cron (por ligar) sobre a outbox e expirações | Já temos Worker Cloudflare |
| S3 pré-assinado | Supabase Storage (por ligar) com limite de fotos do plano | Mesma base, RLS coerente |
| Admin analytics | Admin existente + ecrã Planos (receita, pendentes, a expirar) | Sem Plausible/GA pagos; métricas próprias agregadas |

### Pagamentos em Angola (camada agnóstica)

`packages/planos` define métodos e eventos normalizados; cada
provedor futuro é um adaptador que verifica assinatura, relê o estado
no provedor (lição `syncUserSubscription`) e chama
`aplicarEventoProvedor` (idempotente por id do evento):

1. **Agora — manual**: dono pede plano → subscrição
   `pendente_pagamento` + pagamento com referência
   `PROD-AAAAMMDD-XXXXXX` → paga por Multicaixa Express/transferência
   com a referência na descrição → admin confirma no ecrã Pagamentos
   (um clique) → subscrição ativa 30 dias, `businesses.plano_atual`/
   `destaque_ate` sincronizados por trigger, e-mail de confirmação na
   outbox. Renovação soma ao fim atual (não rouba dias pagos).
2. **Depois — Multicaixa online**: GPO (Gateway de Pagamentos Online
   da EMIS, adesão via banco, integração API/iFrame, confirmação por
   callback) ou referência Multicaixa (entidade pedida ao banco, em
   regra via intermediário/PSP). Exige empresa/conta bancária/NIF e
   contrato — decisão e passos de Samuel no banco.
3. **Talvez — cartão internacional**: Polar/Paddle como merchant of
   record (verificar payout para Angola e taxas na altura); Stripe
   direto não serve para empresa baseada em Angola.

Sem pagamento, o negócio cai para o plano Grátis — **nunca sai do
catálogo**. Preços pagos nascem por decidir (`null`); os valores no
demo (5 000/12 000 Kz) são fictícios e marcados.

## O que foi implementado nesta ronda (testável, sem partir o existente)

- `packages/planos/` — planos/entitlements, estados, criar pendente,
  confirmar/recusar/cancelar/expirar (idempotente), eventos de
  provedor, instruções manuais PT, resumo do admin, papéis
  (`roles.js`: admin/moderador/dono), dados demo. 14 testes.
- `packages/emails/` — 6 templates PT (boas-vindas, aprovado,
  recusado, pagamento pendente/confirmado, a expirar) com lista
  branca de campos e escape HTML; outbox com idempotência,
  retry/backoff, provedor log e provedor não-configurado. 7 testes.
- `supabase/migrations/0008_planos_subscricoes.sql` — **só ficheiro,
  não aplicada**: `plans` (seed 3 planos, preços pagos NULL),
  `subscriptions`, `payments` (referência única, id externo único
  para webhooks), `email_outbox`, `user_roles` + `is_moderador()`
  compatível com `admins`/`is_admin()`, `businesses.plano_atual`/
  `destaque_ate` protegidos do dono e sincronizados por trigger.
  RLS: público não lê subscrições/pagamentos/e-mails; dono lê os
  seus; admin gere; moderador lê moderação/estatísticas.
- **Ecrã admin `/planos`** (demo funcional, build limpo): resumo
  (ativas, por confirmar, a expirar, receita), separadores Planos e
  preços (criar/editar plano, preço, limites, destaque, IA),
  Subscrições (ativar 30 dias/cancelar/expirar já), Pagamentos
  (confirmar num clique/recusar), Utilizadores e papéis, E-mails
  (pré-visualizar modelos, processar fila em modo log, repetir
  falhados) e Definições (Multicaixa/IBAN/provedor de e-mail/aviso).
  Em modo real lê/grava plans/subscriptions/payments/email_outbox
  via REST (após a migração 0008 ser aplicada).

## O que ainda exige código (com plano) / decisões de Samuel

Prioridade alta:
1. **Aplicar a migração 0008** (aprovação de Samuel, lote pendente) e
   provar o ecrã em modo real com login admin.
2. **Pedir plano na área do dono** (ecrã "Destacar o meu negócio" com
   instruções de pagamento) + endpoint no Worker (service_role) para
   criar subscrição/pagamento com valor/referência do servidor —
   hoje a criação é do admin/demo.
3. **Destaque na busca**: ordenar/selo por `plano_atual`/`destaque_ate`
   (estado efetivo pelas datas) em `packages/busca`/web, sem deixar
   o destaque esconder o mais barato quando a pergunta é preço.
4. **Job diário** (Worker cron): expirar subscrições/pagamentos,
   enfileirar e-mail "a expirar" 7 dias antes, processar outbox.
5. **Preços finais** dos planos (decisão de Samuel, depois é só
   escrever no ecrã de planos) e **número Multicaixa/IBAN** da
   empresa nas definições.

Prioridade média:
6. **Provedor de e-mail real** (Resend ou SMTP): conta + domínio
   verificado (SPF/DKIM) — decisão/custo de Samuel; o adaptador é
   pequeno porque a outbox já existe. Editar texto dos templates no
   ecrã exige tabela de templates (hoje é código em packages/emails).
7. **Papéis no servidor**: RPC/função admin para gravar `user_roles`
   a partir do ecrã (hoje a lista é local/demo; na base, papéis só
   via service_role/SQL) e moderador a aprovar/recusar (privilégios
   por coluna ou RPC de moderação).
8. **Definições no servidor**: tabela `settings` (chave/valor, RLS
   admin) para Multicaixa/IBAN/provedor valerem para todos.
9. **Uploads de fotos** (Supabase Storage): bucket + políticas por
   dono, limite `maxFotos` do plano, compressão no browser.
10. **Limites de produtos** do plano impostos na área do dono/RLS
    (hoje os entitlements são lógica testada, ainda não travam).

Prioridade baixa / futuro:
11. Adaptador Multicaixa GPO/referência ou Polar (contrato primeiro).
12. Faturas/recibos, reembolsos no ecrã, percentagem sobre transações
    (monetização futura), créditos IA avulsos estilo credits10.
13. Observabilidade: logs/erros centralizados e alertas (hoje:
    testes + CI + logs da Cloudflare/Supabase).
