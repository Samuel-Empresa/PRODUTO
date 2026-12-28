# Mapa de app completa — Open SaaS como referência

Data: 2026-12-28. O Open SaaS (wasp-lang/open-saas, MIT) é o guia de
como uma app web completa é feita: auth, planos, admin, e-mails,
jobs, uploads, organização de código. Não integramos o código dele;
usamos a arquitetura como lista de verificação para auditar e
completar esta plataforma (Supabase + Next admin/dono + Astro web +
Worker Cloudflare). Detalhe da adaptação em
`docs/open-saas-adaptacao.md`.

Legenda de prioridade do que falta: **P1** = a seguir (bloqueia
monetização/gestão real), **P2** = importante a seguir, **P3** =
futuro/quando houver escala.

| Área (Open SaaS) | Já tínhamos | Acrescentado nesta ronda | Falta (prioridade) |
|---|---|---|---|
| **Organização de código** (por funcionalidade, spec central) | Monorepo `apps/` (web/admin/dono/worker) + `packages/` por domínio (busca, registo, dono, procura, metricas) | `packages/planos`, `packages/emails`, ecrã `apps/admin/app/planos` | — (manter o padrão: lógica pura em packages, ecrãs finos) |
| **Auth** (e-mail verificado + social, sessões) | Supabase Auth no admin e na área do dono (login/criar conta); público sem conta | Papéis formais admin/moderador/dono (lógica + `user_roles` na migração 0008) | Login social Google (P3); recuperação de senha provada em real (P2); gravar papéis a partir do ecrã via RPC admin (P2) |
| **Autorização/papéis** (admin/user, `isAdmin`) | `admins` + `is_admin()` + RLS dono por `owner_id`; anti-auto-aprovação | Moderador (lê moderação/estatísticas, não toca em dinheiro), `is_moderador()`, permissões por papel testadas | Moderador a aprovar/recusar com segurança (RPC/colunas) (P2) |
| **Planos e subscrições** (hobby/pro, estados, período, cancelAtPeriodEnd) | — (gratuito para todos, sem planos) | Planos grátis/destaque/ia-pro, entitlements (produtos/fotos/destaque/IA), estados pendente/ativa/expirada/cancelada, ecrã de planos/preços editável, migração 0008 | Preços finais (decisão Samuel, P1); pedir plano na área do dono + endpoint servidor (P1); destaque a ordenar/selo na busca (P1); limites impostos ao criar produtos/fotos (P2) |
| **Pagamentos** (Stripe/Polar checkout + webhooks idempotentes, reler estado no provedor) | — | Camada agnóstica: manual Multicaixa/transferência com referência e confirmação num clique; eventos normalizados idempotentes para GPO/referência/Stripe/Polar | Aplicar migração 0008 e provar em real (P1); contrato Multicaixa GPO/referência via banco/PSP (P3, decisão Samuel); faturas/reembolsos no ecrã (P3) |
| **Créditos/uso IA** (credits10, débito por uso) | IA de busca no Worker com fallback de provedores; sem contagem por dono | Entitlement `iaPro` + `iaMensagensMes` no plano IA Pro | Assistente IA do dono em si + contagem/débito de uso (P2/P3) |
| **Admin** (analytics, utilizadores, filtros) | Admin Next: resumo, moderação, negócios, produtos, categorias, estatísticas + prioridades de captura | Ecrã Planos e pagamentos: resumo (ativas/pendentes/a expirar/receita), planos, subscrições, pagamentos, utilizadores/papéis, e-mails, definições | Utilizadores reais do Supabase Auth no ecrã (P2, precisa de função servidor); definições guardadas no servidor (P2) |
| **E-mails transacionais** (SendGrid/Mailgun/SMTP, verificação, avisos) | Só e-mails do Supabase Auth (por provar em real) | 6 templates PT com lista branca, outbox com idempotência/retry/backoff, pré-visualização e fila no admin, modo log | Provedor real Resend/SMTP + domínio verificado SPF/DKIM (P2, decisão/custo Samuel); editar templates no ecrã (P3); ligar eventos (aprovado/pagamento) a enfileirar (P1, com a migração) |
| **Jobs/filas** (pg-boss, cron de estatísticas) | need_cache com TTL no Worker; sem jobs agendados | Lógica pronta: expiração por datas, aviso a expirar, processar outbox | Job diário Worker cron: expirar subscrições/pagamentos, e-mail 7 dias antes, processar outbox, resumo diário ao admin (P1); resumos semanais ao dono (P3) |
| **Uploads** (S3 URLs pré-assinadas, ficheiros do utilizador) | Sem uploads (catálogo sem fotos geridas pelo dono) | Limite `maxFotos` por plano (entitlement) | Supabase Storage: bucket, políticas por dono, upload/compressão na área do dono, fotos no catálogo (P2) |
| **Landing/marketing** (landing, blog/docs Astro, SEO) | Web Astro com busca, páginas bairro/categoria/negócio, SEO/GEO, JSON-LD, PWA, privacidade/termos rascunho | — | Página de preços/destaque para donos (P2, depois dos preços); nome/domínio finais (decisão Samuel, P1 para lançamento); blog/conteúdo (P3) |
| **Analytics** (Plausible/GA + stats job) | `search_history` agregado com privacidade, prioridades de captura, métricas do dono (WhatsApp/visualizações, migração 0005 por aplicar) | Resumo de receita/subscrições no ecrã de planos | Aplicar 0005 (P1, lote pendente); funil registo→aprovado→pago no admin (P2); analytics web leve sem cookies (P3) |
| **Testes** (E2E Playwright, unitários) | Suite raiz Node (118), testes web, E2E locais, cobertura dos módulos críticos | +21 testes (planos 14, e-mails 7) no glob da raiz | E2E de browser real (login admin/dono, confirmar pagamento) quando houver contas de teste (P2) |
| **CI/deploy** (um comando, Railway/Fly) | CI GitHub (builds + testes, sem secrets), previews Cloudflare Pages, Worker deployado | Build admin com rota /planos provado | Redeploy previews + push do lote pendente (aprovação Samuel, P1); ambientes staging/produção separados (P3) |
| **Observabilidade** (logs, erros) | Logs Cloudflare/Supabase; erros simples na UI | Erros de fila de e-mail visíveis no admin (`falhado` + último erro) | Alertas (pagamento pendente antigo, outbox falhada, Worker em baixo) (P2); registo de auditoria de ações do admin (quem confirmou/moderou) (P2) |
| **Definições/config** (env vars, ADMIN_EMAILS) | Variáveis públicas por app; secrets só no painel Cloudflare | Ecrã Definições (Multicaixa/IBAN/provedor/aviso) demo/local | Tabela `settings` no servidor com RLS admin (P2); nunca segredos no ecrã/base pública |

## Leitura rápida

- **Completo ou quase**: organização, auth base, admin de catálogo,
  landing/busca/SEO, testes, CI/previews.
- **Bases postas nesta ronda, falta ligar em real**: planos,
  subscrições, pagamentos manuais, papéis, e-mails/outbox, ecrã de
  gestão sem código. O passo que destrava é aplicar a migração 0008
  (aprovação de Samuel) e provar com login admin.
- **Ainda por construir**: jobs agendados, uploads de fotos,
  destaque na busca, pedir plano na área do dono, provedor de e-mail,
  observabilidade/alertas.
- **Decisões de Samuel**: preços dos planos, número
  Multicaixa/IBAN da empresa, provedor de e-mail/domínio, nome e
  domínio finais, contrato Multicaixa online (futuro).
