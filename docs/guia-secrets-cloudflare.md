# Guia rápido — ligar a IA real (secrets da Cloudflare)

Estado a 22 de dezembro de 2026: a pré-visualização está em
https://produto-preview.pages.dev/ ligada aos dados reais do Supabase
(ainda os 3 negócios de exemplo, marcados fictícios) e o Worker de IA
está deployado, mas sem as chaves de IA. As chaves guardadas no cofre
não passam sozinhas para a Cloudflare — é este passo, feito por ti no
painel, que falta. Nenhuma chave se cola no chat.

## 1. Primeiro: regenerar a secret key do Supabase

A secret key antiga foi colada no chat uma vez, por isso deixa de ser
segura. No painel do Supabase, projeto **Produto**:

1. **Settings → API Keys**.
2. Na **secret key** (a que começa por `sb_secret_`), escolhe regenerar/rodar.
3. Guarda a nova só para o passo 2. Não a coles no chat nem em nenhum ficheiro.

A **publishable key** (`sb_publishable_...`) é outra coisa: é pública por
desenho, já está configurada e não precisa de ser regenerada.

## 1.5. Não guardaste as chaves dos provedores? Cria novas

As chaves que deste à Muse estão no cofre seguro e nem a Muse as vê —
não dá para tas devolver. Não faz mal: cria uma chave nova em cada
provedor, só para o Worker, e desta vez guarda cada uma também no teu
gestor de senhas. As antigas continuam a funcionar com a Muse.

1. **OpenRouter** — https://openrouter.ai/settings/keys → Create Key,
   nome **PRODUTO-WORKER** → valor do secret `OPENROUTER_API_KEY`.
2. **Groq** — https://console.groq.com/keys → Create API Key →
   valor do secret `GROQ_API_KEY`.
3. **Kafox** — painel em https://kafox.dev → Chaves → gerar nova →
   valor do secret `KAFOX_API_KEY`.
4. **Upstash** — índice **produto** → separador REST: lá estão o URL e
   o token, é só copiar → secrets `UPSTASH_VECTOR_REST_URL` e
   `UPSTASH_VECTOR_REST_TOKEN`.

## 2. Pôr os secrets no Worker da Cloudflare

No painel da Cloudflare: **Workers & Pages → catalogo-worker →
Settings → Variables and Secrets → Add → Secret**, um de cada vez,
com estes nomes exactos:

| Nome do secret | Valor |
|---|---|
| `OPENROUTER_API_KEY` | a tua chave do OpenRouter |
| `GROQ_API_KEY` | a tua chave do Groq |
| `KAFOX_API_KEY` | a tua chave do Kafox |
| `UPSTASH_VECTOR_REST_URL` | o endereço REST do índice vetorial `produto` no Upstash |
| `UPSTASH_VECTOR_REST_TOKEN` | o token REST desse índice |
| `SUPABASE_URL` | `https://sskanfxoxfydddtexaxp.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | a **nova** secret key do passo 1 (só aqui, nunca no browser) |

Depois de guardar, o Worker volta a deployar sozinho. Diz-me
"secrets postos" e eu testo logo: saúde do Worker, busca com IA real
(OpenRouter → Groq → Kafox) e cache de necessidades, e confirmo-te o
resultado com prova.

Lista para riscares à medida que fazes:

- [ ] Secret key do Supabase regenerada (passo 1)
- [ ] `OPENROUTER_API_KEY` (chave nova, passo 1.5)
- [ ] `GROQ_API_KEY` (chave nova)
- [ ] `KAFOX_API_KEY` (chave nova)
- [ ] `UPSTASH_VECTOR_REST_URL`
- [ ] `UPSTASH_VECTOR_REST_TOKEN`
- [ ] `SUPABASE_URL`
- [ ] `SUPABASE_SERVICE_ROLE_KEY` (a nova secret do passo 1)

## 3. A seguir (quando quiseres): conta de administrador

Para entrares no dashboard admin com login real falta criar o teu
utilizador no Supabase (**Authentication → Users → Add user**, com o
teu e-mail e uma senha tua, que não partilhas) e registá-lo como
admin. Criado o utilizador, diz-me o e-mail e eu faço o registo de
admin e testo o login contigo.
