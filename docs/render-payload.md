# Pôr o painel Payload no Render gratuito — guia do Samuel

Aprovado por Samuel em 2026-12-28 (“Para o render gratuito.”).
Preparação feita e testada localmente; **falta só a tua conta Render e os
valores secretos, que só tu podes pôr nos painéis.**

O que fica onde:

- **Site público** (clientes): continua na Cloudflare Pages, rápido, sem mudar.
- **Painel Payload** (ferramenta **interna tua/da equipa**, para gerir tudo):
  Render gratuito, região Frankfurt. Nota de Samuel (2026-12-28): os
  gerentes dos negócios praticamente não vão usar o painel, apenas
  visualizar — a vista simples só de leitura para gerentes é uma frente
  separada, a confirmar com ele; as permissões atuais não mudam por agora.
  Painel pouco usado reforça a escolha: o sono do gratuito é aceitável.
- **Base de dados do painel**: Postgres do Supabase que já temos, schema
  separado `payload` (não mistura com as tabelas públicas).
- **Fotos**: Cloudflare R2 (10 GB gratuitos/mês).
- Configuração do serviço: `render.yaml` na raiz do repositório.
  **Pré-requisito: esse ficheiro tem de estar no GitHub** (push) antes do
  passo 3. Se ainda não estiver, diz-me e tratamos disso primeiro.

> ⚠️ **Regra de ouro:** nenhuma senha/chave se cola no chat, no GitHub ou
> neste guia. Cada valor cola-se **só** no campo certo do painel do Render
> (passo 3). Se um ecrã teu não mostrar exatamente os nomes abaixo, para e
> diz-me o que vês (sem segredos) — os menus mudam e confirmamos juntos.

Faz **um passo de cada vez** e diz-me “feito” (ou o erro, sem segredos)
antes de avançar.

---

## Passo 1 — Criar a conta Render

1. Vai a **render.com** → **Get Started** (ou **Sign Up**).
2. Entra com a tua conta **GitHub** (a mesma do repositório
   `Samuel-Empresa/PRODUTO`) — assim o Render já fica ligado ao GitHub.
3. Se pedir para autorizar a app do Render no GitHub, autoriza e, se
   perguntar quais repositórios, escolhe só `Samuel-Empresa/PRODUTO`
   (confirma no teu ecrã; os nomes exatos podem variar).
4. Plano **Hobby/gratuito**. Se pedir cartão para o plano gratuito, **para**
   e diz-me — não é suposto gastar nada.

Diz-me quando vires o painel (Dashboard) do Render.

## Passo 2 — Juntar os valores secretos (sem os colares no chat)

Guarda cada valor no teu gestor de senhas. Vais colá-los no passo 3.

### 2a. `DATABASE_URL` — ligação ao Postgres do Supabase

1. Painel do Supabase → projeto **Produto** → botão **Connect** (no topo).
2. Escolhe **Session pooler** (porta **5432**, endereço com
   `pooler.supabase.com`). **Não** uses “Transaction pooler” (6543 — parte
   as migrações) nem “Direct connection” (IPv6 — o Render pode não chegar).
3. Copia a URI. Ela traz um marcador tipo `[YOUR-PASSWORD]`: substitui
   **só esse marcador** pela senha da base de dados do projeto.
   - Não sabes a senha? Supabase → **Settings → Database → Reset database
     password**. Atenção: trocar a senha pode afetar outras ligações que a
     usem; se tiveres dúvida, para e pergunta-me antes.
4. Resultado final é uma linha que começa por `postgresql://postgres.`.
   Não apagues parâmetros no fim (ex.: `?sslmode=...`) se vierem.

### 2b. `SUPABASE_SERVICE_ROLE_KEY` — chave secreta do Supabase

1. Supabase → **Settings → API Keys** (confirma o nome no teu ecrã).
2. Copia a chave **secreta** (`service_role` ou a nova `sb_secret_...`).
   **Não** é a publishable/anon.
3. Importante: a secret que uma vez foi colada no chat **não se usa**.
   Se ainda não a regeneraste, regenera primeiro e usa a nova aqui.

### 2c. Fotos no R2 — `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`

1. Painel da Cloudflare → **R2 Object Storage**.
   - Se pedir para ativar o R2 com método de pagamento, **para e diz-me**
     antes de pôr cartão. (Alternativa: Supabase Storage; decidimos juntos.)
2. **Create bucket** → nome `produto-fotos` → criar. Esse nome é o
   `S3_BUCKET`.
3. No R2, procura **Manage R2 API Tokens** → **Create API token**
   (confirma os nomes no teu ecrã):
   - Permissão: **Object Read & Write**.
   - Âmbito: só o bucket `produto-fotos`, se der para escolher.
4. No fim ele mostra **Access Key ID** (= `S3_ACCESS_KEY_ID`) e
   **Secret Access Key** (= `S3_SECRET_ACCESS_KEY`). A secret só aparece
   uma vez — guarda-a logo no gestor de senhas.
5. `S3_ENDPOINT` é `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, onde
   `<ACCOUNT_ID>` é o ID da tua conta Cloudflare (aparece no painel do R2 /
   na página do token — confirma no ecrã). `S3_REGION` já vai preenchido
   como `auto` no Blueprint, não precisas de o arranjar.

### 2d. Os que não precisas de arranjar

- `PAYLOAD_SECRET`: o Render gera sozinho (está no `render.yaml`).
- `SUPABASE_URL`, `PAYLOAD_DB_SCHEMA`, `S3_REGION`, `NODE_VERSION`: já vão
  preenchidos no Blueprint.
- `NEXT_PUBLIC_SERVER_URL`: no passo 3 escreve
  `https://produto-painel.onrender.com`. Se o Render der outro nome ao
  serviço (nome ocupado), corrigimos depois no passo 4 — sem perder nada.

## Passo 3 — Criar o serviço a partir do Blueprint

1. Render → **New** → **Blueprint**.
2. Escolhe o repositório **`Samuel-Empresa/PRODUTO`** e a branch **main**.
   O Render lê o `render.yaml` da raiz e mostra 1 serviço:
   `produto-painel`, plano **Free**, região **Frankfurt**.
   - Se mostrar plano pago ou mais serviços, **para** e diz-me.
3. Ele pede os valores marcados `sync: false`. Cola, um a um:
   `DATABASE_URL`, `NEXT_PUBLIC_SERVER_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. Confirma/cria (**Apply**/**Create** — confirma o botão no teu ecrã).
   O primeiro deploy começa: instalar, compilar, correr as migrações
   (criam as tabelas do painel no schema `payload` do Supabase) e arrancar.
   Pode demorar vários minutos.
5. Acompanha em **Logs**. Erro? Copia-me só as linhas do erro **sem**
   valores secretos (nunca a linha da `DATABASE_URL` inteira).

## Passo 4 — Confirmar que funcionou

1. Abre o endereço do serviço (o Render mostra-o no topo, tipo
   `https://produto-painel.onrender.com`).
   - Se for diferente do que puseste em `NEXT_PUBLIC_SERVER_URL`:
     Render → serviço → **Environment** → corrige a variável → guarda
     (ele faz redeploy). Só depois continua.
2. Abre `<endereço>/saude`. Deve responder um JSON com `"ok": true`,
   `"baseDeDados": "postgres"`, `"fotosExternas": true`,
   `"syncSupabase": true`. Se algum estiver `false`/sqlite, diz-me qual.
3. Abre `<endereço>/admin`. Numa instalação nova ele pede para **criar o
   primeiro utilizador**: o teu nome, o teu e-mail e uma senha forte nova
   (guardada no gestor de senhas). Esse primeiro utilizador nasce
   **administrador** automaticamente.
   - **Nunca** correr o seed/demo em produção: as contas demo
     (`admin@demo.local` etc.) **não existem** aqui e é assim que deve ficar.
     Se algum dia aparecerem, apaga-as em Utilizadores.
4. Entra no painel e faz a prova rápida: criar uma categoria de teste,
   enviar uma foto de teste em **Fotos** e confirmar que aparece.
   Depois apaga os testes.
5. Confirma que o site público continua igual:
   https://produto-preview.pages.dev/

## Limites do plano gratuito (para não haver surpresas)

- **Adormece** após ~15 minutos sem uso; o primeiro acesso a seguir pode
  demorar **~1 minuto** a acordar. Só afeta o painel, não o site público.
- **512 MB de RAM** e disco **temporário**: por isso a base de dados está no
  Supabase e as fotos no R2 — nada importante vive no disco do Render.
- Sem deploy automático: cada publicação é manual (passo seguinte), para
  nada ir ao ar sem tu saberes.
- Quando houver donos reais/receita, muda-se para um VPS pequeno sempre
  ligado, sem mudar a arquitetura.

## Publicar uma versão nova (depois do primeiro deploy)

1. Código novo entra no GitHub (push para `main`) — como até aqui.
2. Render → serviço `produto-painel` → **Manual Deploy** →
   **Deploy latest commit**.
3. As migrações novas (se houver) correm sozinhas no arranque, antes de
   servir. Se uma migração falhar, o serviço não arranca e o erro fica nos
   **Logs** — diz-me o erro (sem segredos) e corrigimos; não forces nada.
4. Mudanças de variáveis: **Environment** → editar → guardar faz redeploy.

## Migrações da base de dados do painel (regra para o futuro)

- O schema do Payload **nunca** se sincroniza “a olho” contra o Postgres
  (`push: false` na configuração).
- Quando o modelo mudar (campo/coleção nova), gera-se uma migração
  versionada em `apps/cms-payload/src/migrations/` com
  `npm run payload -- migrate:create <nome>`, revê-se o SQL e só depois vai
  no push. No Render ela corre no arranque (`payload migrate`).
- A migração inicial (`20261228_050808_inicial`) já está criada e revista:
  cria o schema `payload` e as 22 tabelas do painel, sem tocar em
  `public.*`.

## Se algo correr mal

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Build falha com falta de memória | Compilação pesada para o gratuito | Diz-me; reduzimos o consumo do build |
| Logs: erro de ligação à base de dados | `DATABASE_URL` errada (pooler/senha) | Confirmar Session pooler 5432 e senha; corrigir em Environment |
| `/saude` com `fotosExternas: false` | Falta variável `S3_*` | Preencher em Environment e redeploy |
| Upload de foto falha | Token R2 sem permissão/bucket errado | Confirmar Object Read & Write no bucket certo |
| Login no /admin recusa/volta atrás | `NEXT_PUBLIC_SERVER_URL` ≠ endereço real | Corrigir a variável (passo 4.1) |
| Primeiro acesso muito lento | Serviço a acordar do sono | Normal no gratuito (~1 min) |
| Serviço não arranca após deploy | Migração falhou | Ver Logs; não apagar nada; dizer-me o erro |
