# PRODUTO — Dashboard Admin (Next.js)

Painel de administração conforme a documentação (`tech_stack_definicao.md`:
dashboard/admin em Next.js). Export estático (`output: 'export'`,
pasta `out/`) alojado no Cloudflare Pages (plano gratuito, noindex):
pré-visualização em https://produto-admin-preview.pages.dev/
(modo real com a publishable key; login de admin necessário).

## Correr localmente

```bash
cd apps/admin
npm install
npm run dev        # http://localhost:3100
npm run build      # export estático para out/
npm start          # serve o out/ em http://localhost:3100
```

## Modo demo (sem variáveis)

Sem `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`, o admin
corre em **modo demo**: faixa amarela no topo, dados **fictícios**
(`is_exemplo`, marcados "(fictício)") guardados só no browser
(localStorage). Serve para Samuel visualizar e testar os fluxos
(moderação, CRUD, estatísticas) sem conta nem chave.

## Ligar ao Supabase real

1. Copia `.env.example` para `.env.local` e preenche a anon/publishable
   key (Supabase → Settings → API). **Nunca** a service_role no browser.
2. Cria o utilizador admin em Supabase Auth (email/senha) e regista-o
   como admin (SQL editor, uma vez):
   `insert into public.admins (user_id) select id from auth.users where email = 'O_TEU_EMAIL';`
3. Entra em `/login`. A RLS (migrações 0001–0003) só deixa admin gerir
   negócios/produtos/categorias, moderar registos e ler
   `search_history`/`business_private`; dono gere só o seu e nunca muda
   o estado (trigger força `pendente` na criação).

## O que faz

- **Resumo**: pendentes, ativos, produtos, buscas, sem resultado.
- **Moderação**: registos `pendente` → aprovar (fica visível) / recusar
  (com motivo). Pendente nunca aparece publicamente.
- **Negócios**: listar, criar (entra pendente), editar, ativar/desativar
  (suspender/reativar), aprovar, reavaliar. Validação partilhada de
  `packages/registo` (NIF, WhatsApp +244, horário, município, preço KZ).
- **Produtos/serviços**: listar, criar, editar, ativar/desativar, preço
  formatado em Kz.
- **Categorias**: listar, criar, editar.
- **Estatísticas**: consultas frequentes (só acima do limiar de
  privacidade) e **prioridades de captura** — procura sem resposta de
  `search_history` agregada por termo/categoria/bairro
  (`packages/procura`), com sugestão de negócio a captar primeiro.

Login via Supabase Auth REST (email/senha), dados via PostgREST com o
JWT do utilizador — sem SDK, sem secrets no código.
