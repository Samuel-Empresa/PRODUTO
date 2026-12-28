# PRODUTO — Área do dono do negócio (Next.js)

Onde o dono gere o seu catálogo: os seus negócios, dados básicos
(nome, categoria, bairro, WhatsApp, horário, descrição, entrega/
garantia/promoção) e CRUD de produtos/serviços (nome, preço KZ,
stock, disponibilidade, categoria, descrição). App separada do
`apps/admin` de propósito: o dono nunca vê moderação nem dados de
outros; o admin é interno. Export estático (`output: 'export'`,
pasta `out/`) alojado no Cloudflare Pages (plano gratuito, noindex):
pré-visualização em https://produto-dono-preview.pages.dev/
(modo real com a publishable key; login do dono necessário).
A rota `/negocios/[id]` gera um HTML placeholder
(`generateStaticParams`) e o `public/_redirects` serve-o para
qualquer id; o componente lê o id real do URL no browser.

## Correr localmente

```bash
cd apps/dono
npm install
npm run dev        # http://localhost:3200
npm run build      # export estático para out/
npm start          # serve o out/ em http://localhost:3200
```

## Modo demo (sem variáveis)

Sem `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`, corre
em **modo demo**: faixa amarela no topo, dados **fictícios**
(`is_exemplo`, marcados "(fictício)") guardados só no browser
(localStorage). Inclui um negócio de outro dono fictício que nunca
aparece — serve para Samuel ver o isolamento e testar os fluxos sem
conta nem chave.

## Ligar ao Supabase real

1. Copia `.env.example` para `.env.local` e preenche a anon/publishable
   key (Supabase → Settings → API). **Nunca** a service_role no browser.
2. O dono cria conta/entrar em `/login` (Supabase Auth email/senha).
   Se a confirmação por email estiver ativa no projeto, ele confirma
   primeiro e depois entra.
3. A RLS das migrações 0001–0003 já cobre a área do dono — **não foi
   precisa migração nova**: "dono gere negocio/produtos/dados privados"
   (`owner_id = auth.uid()`), leitura do próprio registo mesmo pendente,
   e o trigger `proteger_moderacao()` força `pendente` na criação e
   bloqueia o dono de mudar status/moderado_por/motivo_recusa
   (anti-auto-aprovação). Os payloads da app também nunca levam esses
   campos (lista branca em `packages/dono`, testada).
4. Negócio novo registado aqui nasce **pendente**; o admin aprova no
   `apps/admin` (Moderação) antes de aparecer nas buscas. NIF, se dado,
   vai para `business_private` (sem leitura pública).

## O que faz

- **Os meus negócios**: só os da conta (`owner_id = auth.uid()`), com
  estado em português simples (em análise / visível nas buscas / não
  aprovado + motivo / suspenso) e registo de novo negócio validado
  (`packages/registo` + `packages/dono`, erros por campo).
- **Gerir negócio**: editar dados básicos; estado é só leitura.
- **Produtos/serviços**: criar, editar, mostrar/ocultar, apagar
  (com confirmação), preço formatado em Kz, stock/esgotado/oculto.

Login via Supabase Auth REST (email/senha), dados via PostgREST com o
JWT do dono — sem SDK, sem secrets no código. Lógica testada em
`packages/dono/test/` (isolamento, payloads sem moderação, validação).
