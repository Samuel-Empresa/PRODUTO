# Painel de conteúdo — Payload CMS (`apps/cms-payload`)

GUI **interna de Samuel/equipa** para gerir toda a plataforma sem terminal
nem painéis complicados (modelo confirmado em 2026-12-28): só admin/equipa
entra, edita e publica. Gerentes dos negócios **não gerem aqui** — apenas
visualizam na área do gerente (`apps/dono`, só leitura + pedir alteração).
Negócios, produtos, fotos, preços, categorias, planos, utilizadores,
páginas de conteúdo e definições da plataforma — tudo com ecrã.

- **Payload CMS 3.97.0** (MIT, self-host) dentro de **Next.js 16.4.6** /
  React 19.2.9. Painel em `/admin`, API REST em `/api/...`, GraphQL em
  `/api/graphql`.
- Porta local: **3300** (web Astro, admin e dono atuais não são tocados).

## Como correr (local, prova)

Pré-requisito: Node `^22.23.5 || ^24.22.3 || >=26.13.1` (aqui correu em
24.22.1 com aviso de engine, sem falhar).

```bash
cd apps/cms-payload
cp .env.example .env        # gera um PAYLOAD_SECRET longo e aleatório
npm install
npm run seed                # admin + 2 gerentes demo (só leitura), categorias, planos, definições
npm run dev                 # ou: npm run build && npm run start
# abre http://localhost:3300/admin
```

Contas de **demonstração local** (seed; nunca usar em produção):

| Conta | E-mail | Senha demo | Pode |
|---|---|---|---|
| Admin | `admin@demo.local` | `admin-demo-123` | tudo |
| Dono A | `dono-a@demo.local` | `dono-a-demo-123` | só os seus negócios/produtos/fotos |
| Dono B | `dono-b@demo.local` | `dono-b-demo-123` | idem (isolado do A) |

Base local: SQLite num ficheiro (`cms-local.db`, fora do Git). Fotos locais
em `media/` (fora do Git). Segredos só no `.env` (fora do Git).

Testes automatizados:

```bash
npm run test:sync     # 8 testes: mapeamento + sync simulado/mock, sem segredo real
npm run test:painel   # 28 testes ponta-a-ponta (servidor a correr + seed feito)
```

## O que se gere sem código

Atalhos em português no topo do painel + menu por grupos
(**Catálogo / Conteúdo / Administração**). Labels e descrições dos campos
em português simples; interface do Payload em `pt`
(`@payloadcms/translations`).

| Área | Ecrã | Quem mexe | Notas |
|---|---|---|---|
| Negócios | Negócios | admin/equipa | nome, descrição, foto de capa, galeria, categoria, WhatsApp, telefone, bairro, município (lista de Luanda), endereço, horário, entrega, garantia, promoção, mapa (lat/lng), termos/livro. Rascunho → **Publicar**. Moderação (em análise/aprovado/suspenso) e destaque: só admin. Negócio novo nasce "em análise" até a equipa aprovar. |
| Produtos e preços | Produtos e Serviços | admin/equipa | nome, tipo, descrição, **preço KZ**, **foto**, galeria, stock, unidade, disponibilidade (mostrar/esgotado/oculto), condições, categoria, negócio. Rascunho → Publicar. |
| Fotos | Fotos | admin/equipa | upload de imagem, descrição (alt), miniatura/cartão gerados automaticamente (sharp). Também se envia dentro de cada negócio/produto. |
| Categorias | Categorias | admin | nome, slug automático, descrição, ordem, visível/oculta. Gerente não mexe. |
| Planos | Planos | admin | nome, descrição/vantagens, preço KZ/mês, limites de produtos/fotos, destaque na busca, ordem, ativo. Definição visual — cobrança ainda não ligada (ver Faltas). |
| Utilizadores | Utilizadores | admin/equipa | tipo de conta (administrador/gerente) e plano: só admin muda — gerente nunca se promove nem entra no painel. |
| Páginas de conteúdo | Páginas de conteúdo | admin | título, slug automático, texto rico (termos, ajuda, sobre…), rascunho/publicado. |
| Definições | Definições da plataforma | admin | nome da plataforma, slogan, título/texto da página inicial, WhatsApp/e-mail de apoio, modo + mensagem de manutenção. A página `/` deste serviço já lê daqui. |

Regras de acesso (impostas no servidor, em REST/GraphQL/painel —
`src/lib/acesso.ts`):

- **Admin/equipa**: tudo, e é quem entra no painel (`access.admin`).
- **Gerente (role dono)**: não entra no painel interno e não
  cria/edita/apaga negócios, produtos, fotos, planos nem definições
  (403 na API, provado em `test:painel` 28/28); no máximo lê os seus
  dados por API. A vista dele é `apps/dono` (só visualização).
- **Público (sem login)**: só lê negócios publicados **e aprovados**,
  produtos publicados não ocultos, categorias/planos ativos, páginas
  publicadas, definições e fotos.

## Arquitetura Payload ↔ Supabase

```
Dono/Admin ──► Painel Payload (/admin, Next.js) ──► BD do Payload
                      │  hooks afterChange (publicado+aprovado)
                      ▼
               Sync REST (service_role, só servidor)
                      ▼
        Supabase Postgres: businesses / products  ◄── fonte de verdade PÚBLICA
                      ▲
        Web Astro (apps/web) + Worker IA leem daqui (RLS), como hoje
```

- O **Supabase continua a fonte de verdade pública** (busca, RLS, moderação,
  métricas, registo). O Payload é a **base de edição visual** — resolve a
  falta real: fotos/media e CMS completo para trocar texto/foto/preço.
- Sync em `src/lib/sync-supabase.ts` + hooks em `src/lib/hooks.ts`:
  negócio publicado+aprovado → `POST/PATCH /rest/v1/businesses`;
  produto publicado → `products` (precisa do negócio já sincronizado);
  sair do ar/apagar → `ativo=false` no Supabase. O `supabaseId` guardado no
  Payload liga os dois registos (campo só-admin, automático).
- **Sem `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` o sync é simulado**:
  regista no log exatamente o que enviaria (provado nos testes) e nunca
  bloqueia a gravação no painel. Com as variáveis, envia a sério
  (provado contra fetch falso em `test:sync`; **não provado contra o
  Supabase real** — falta a chave service_role no servidor, decisão/acesso
  de Samuel).
- `foto_url` já vai mapeada, mas **a coluna ainda não existe** em
  `businesses`/`products`: no envio real é retirada até haver migração
  (ver Faltas). Na simulação aparece, para ficar visível.
- BD do Payload: SQLite local; produção Postgres com **schema separado
  `payload`** no mesmo Supabase (`PAYLOAD_DB_SCHEMA=payload`), sem misturar
  com as tabelas públicas `public.*`. O adaptador escolhe-se pelo
  `DATABASE_URL` (`file:` → SQLite, `postgres://` → Postgres) em
  `src/payload.config.ts`.
- Fotos: disco local na prova; com `SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY` definidos usa adaptador próprio
  (`src/lib/storage-supabase.ts`) sobre o **Supabase Storage**, bucket
  `produto-fotos` (leitura pública, escrita só servidor; criado no arranque
  se não existir; migração declarativa `supabase/migrations/0012_storage_fotos.sql`,
  não aplicada). Sem chaves novas e sem R2 (Cloudflare pede cartão).
  Testado com mock (`npm run test:storage` 8/8), **não provado** contra
  bucket real.

## Caminho de produção gratuito (honesto)

O Payload precisa de um **servidor Node a correr** (Next.js completo) +
base de dados + storage de fotos. **Cloudflare Pages não corre isto**
(Pages é estático/functions; o admin/API do Payload são rotas de servidor
Next). Worker puro também não é o caminho normal — existe template oficial
`with-cloudflare-d1` (D1+R2), mas é outra arquitetura (SQLite D1, limites
de Worker, sharp limitado) e não foi provado aqui.

Opções reais, por ordem prática:

1. **Render (free web service)** ou similar: corre o Next, mas o plano
   grátis **adormece** sem uso (primeiro acesso lento) e o disco é
   temporário → BD tem de ser o Postgres do Supabase (schema `payload`) e
   fotos no Supabase Storage. Serve para começar/piloto.
2. **Vercel (Hobby)**: Next nativo e rápido, mas Hobby é para uso
   pessoal/não-comercial (confirmar termos antes de negócio a sério) e
   também exige BD/storage externos (Supabase).
3. **VPS barato** (quando houver receita): um só sítio para painel+BD,
   sem adormecer; deixa de ser grátis.

Em qualquer opção, produção pede (sem código para o Samuel, mas com
acessos dele):

1. `DATABASE_URL` Postgres do Supabase (pooler) + `PAYLOAD_DB_SCHEMA=payload`;
   correr migrações do Payload uma vez (`npm run payload migrate:create` /
   `migrate`) em vez do push automático de desenvolvimento.
2. Fotos no Supabase Storage com a mesma `SUPABASE_SERVICE_ROLE_KEY`
   (bucket `produto-fotos` criado no arranque; sem variáveis novas).
3. `PAYLOAD_SECRET` forte, `NEXT_PUBLIC_SERVER_URL` do domínio do painel,
   `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` só no servidor do painel.
4. Criar o admin real e **apagar as contas demo**; ligar adaptador de
   e-mail (recuperação de senha) — hoje e-mails vão para o log.
5. Migração `foto_url` no Supabase + web Astro a mostrar fotos, definições
   e páginas vindas do painel (hoje a web lê businesses/products sem foto).

**Decisão de Samuel (2026-12-28): Render gratuito.** Preparação feita:
`render.yaml` na raiz (1 web service free, Frankfurt, deploy manual,
migrações no arranque, health `/saude`), migração inicial versionada em
`src/migrations/` (schema `payload`, `push: false` contra Postgres),
primeiro utilizador nasce admin, e guia passo a passo em
`docs/render-payload.md`. O painel é ferramenta **interna de Samuel/equipa**
(gerentes dos negócios só visualizam; vista de leitura é frente separada a
confirmar — permissões não alteradas). Falta: conta Render + valores
secretos postos por Samuel nos painéis e primeiro deploy (fotos no
Supabase Storage, sem R2/cartão — 2026-12-29).
Sem gastos, sem deploy feito, sem segredos reais em ficheiros.

## Faltas registadas (com plano)

Tudo o que hoje ainda não se faz só com ecrãs, para não ficar escondido:

1. **Contas duplicadas**: utilizadores do Payload ≠ Supabase Auth (registo
   público/dono atual). Plano: ponte de identidade (mesmo e-mail, dono
   criado nos dois lados pelo admin/registo) ou, a prazo, o painel passar a
   ser a única entrada do dono. Decisão de produto pendente.
2. **Sync real por provar + sem fila de repetições**: erro de sync fica no
   log; falta estado de sync visível no painel e repetição automática.
   Plano: coleção "Sincronizações" (estado/erro/botão repetir) alimentada
   pelos hooks.
3. **`foto_url` no Supabase + fotos na web/busca**: migração
   `businesses.foto_url`/`products.foto_url` (e galeria) + Astro a mostrar;
   depois retirar `foto_url` de `COLUNAS_EM_FALTA`.
4. **Importar o existente**: negócios/produtos já no Supabase ainda não
   aparecem no painel. Plano: script de importação única Supabase→Payload
   (com `supabaseId` preenchido) antes de abrir o painel a donos reais.
5. **Limites de plano não impostos** (produtos/fotos por plano) e
   **cobrança não ligada** (Multicaixa Express/transferência, não Stripe).
   Plano: hooks de limite por plano + registo manual de pagamento no
   painel primeiro.
6. **E-mail** (recuperação de senha, avisos de aprovação): ligar adaptador
   SMTP/Resend quando houver domínio.
7. **Definições/páginas ainda não alimentam a web Astro** (só a página `/`
   deste serviço lê as definições). Plano: web lê `/api/globals/definicoes`
   e `/api/pages` (ou sync para Supabase) no build/SSR.
8. **Dono apagar negócio**: só admin apaga (proteção contra engano);
   dono pode ocultar produtos e pedir suspensão. Rever se Samuel quiser.
9. **Métricas/procura sem resposta** continuam no admin atual/Supabase —
   não duplicadas aqui. Plano: atalhos do painel para o admin atual, ou
   coleções de leitura quando o sync estiver real.

## Estrutura

```
src/payload.config.ts     configuração (BD, storage, i18n pt, painel)
src/collections/          Users, Media, Categories, Plans, Businesses, Products, Pages
src/globals/              SiteSettings (Definições da plataforma)
src/lib/acesso.ts         regras admin/dono/público
src/lib/hooks.ts          slug, anti-auto-aprovação, dono do produto/foto, sync
src/lib/sync-supabase.ts  mapeamento + envio REST (simulado sem chaves)
src/components/           atalhos PT do painel + logo/nome
src/seed.ts               contas/categorias/planos demo (idempotente)
scripts/teste-sync.ts     testes do sync (mock)
scripts/teste-painel.mjs  testes ponta-a-ponta REST
```

Base: template oficial `blank` do Payload v3.97.0 (rotas `(payload)`),
adaptado. Apps existentes (`web`, `admin`, `dono`, `worker`) intactas.
