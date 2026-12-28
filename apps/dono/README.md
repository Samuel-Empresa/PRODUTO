# PRODUTO — Área do gerente do negócio (Next.js, só visualização)

Modelo confirmado por Samuel em 2026-12-28: quem gere a plataforma é a
equipa interna no Payload (GUI); o gerente **apenas visualiza** o seu
negócio, produtos/preços, estado e métricas/contactos, e pede alterações
à equipa com o botão **“Pedir alteração”** (WhatsApp). Não há
criar/editar/apagar nesta área — a escrita está bloqueada também na
lógica (`bloquearEscritaGerente` em `packages/dono`, testado), não só
escondida na UI. App separada de propósito: o gerente nunca vê moderação
nem dados de outros. Export estático (`output: 'export'`,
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
3. A RLS das migrações 0001–0003 continua como está (isolamento
   `owner_id = auth.uid()`, leitura do próprio registo mesmo pendente,
   trigger `proteger_moderacao()` anti-auto-aprovação) — **sem migração
   nova nem enfraquecer segurança**. Nota honesta: a RLS ainda permitiria
   escrita do dono por API direta; esta app já não a usa nem expõe, e
   apertar a RLS para só-leitura é migração futura a aprovar por Samuel.
4. **“Pedir alteração”**: define `NEXT_PUBLIC_WHATSAPP_APOIO` (número real
   da equipa, decidido por Samuel) no deploy. Sem número, o botão fica
   desativado com aviso — nunca se inventa contacto.

## O que faz

- **O meu negócio**: só os da conta (`owner_id = auth.uid()`), com
  estado em português simples (em análise / visível nas buscas / não
  aprovado + motivo / suspenso).
- **Ver negócio**: dados básicos e estado, só leitura.
- **Produtos/serviços**: lista com preço em Kz, stock e disponibilidade,
  só leitura; cada linha tem “Pedir alteração”.
- **Métricas**: contactos WhatsApp e visualizações (7/30 dias).

Login via Supabase Auth REST (email/senha), dados via PostgREST com o
JWT do gerente — sem SDK, sem secrets no código. Lógica testada em
`packages/dono/test/` (isolamento, escrita bloqueada, link de pedido).
