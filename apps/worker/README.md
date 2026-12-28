# Worker proxy de IA (MVP)

Cloudflare Worker em JavaScript puro, sem dependências de runtime. É a única
peça que fala com OpenRouter/Groq/Kafox e com o Upstash Vector: as chaves
vivem em secrets do Worker e **nunca chegam ao browser**
(`seguranca_plataforma.md` §1.3).

A lógica pura de intenção/ranking vive em `../../packages/busca` e é importada
daqui — o frontend pode usar o mesmo módulo para pré-ordenar resultados do
Minisearch antes de chamar este Worker.

## Endpoints

### `GET /api/saude`
Estado do serviço e do que está configurado (booleanos, nunca valores):
```json
{ "ok": true, "servico": "catalogo-worker", "versao": "0.1.0",
  "configurado": { "openrouter": true, "groq": false, "kafox": false, "upstashVector": true, "needCache": true } }
```

### `POST /api/busca-ia`
Recebe a pergunta e os candidatos já encontrados (Minisearch/Supabase/vetorial),
extrai a intenção, ordena e pede à IA um resumo curto sobre os resultados.

Pedido:
```json
{
  "pergunta": "loja perto de mim que vende arroz a 750KZ",
  "candidatos": [
    { "id": "p1", "nome": "Arroz branco 5kg", "negocio": "Loja do Bairro",
      "preco_kz": 780, "distancia_km": 0.4, "stock": 3 }
  ],
  "localizacao": { "lat": -8.944, "lng": 13.28 },
  "limite": 10
}
```
`localizacao` é opcional (só com consentimento GPS; sem ela usa-se
`distancia_km` dos candidatos, se vier). Campos extra dos candidatos
(NIF, WhatsApp, telefone…) são ignorados: não vão para o prompt nem são
ecoados — o frontend já os tem.

Resposta:
```json
{
  "ok": true,
  "pergunta": "loja perto de mim que vende arroz a 750KZ",
  "intencao": { "termos": ["arroz"], "precoAlvoKz": 750, "precoMaxKz": null,
                "querPerto": true, "querMaisBarato": false, "quantidade": null,
                "ordenacao": "distancia" },
  "resultados": [
    { "id": "p1", "nome": "Arroz branco 5kg", "negocio": "Loja do Bairro",
      "preco_kz": 780, "distancia_km": 0.4, "stock": 3,
      "pontuacao": 82.1, "motivos": ["perto dos 750 KZ que pediste", "a 400 m de ti"] }
  ],
  "resumo": "…", "sugestoes": ["Mostrar só o mais barato"],
  "fonte": "ia", "provedor": "openrouter", "modelo": "…:free"
}
```
Cache de necessidades (**need_cache**, `src/need-cache.js`): antes de chamar
a IA, lê a tabela `need_cache` do Supabase com a chave da necessidade
normalizada (termos canónicos PT-AO + preço/perto/mais barato/bairro +
impressão digital id/preço/stock dos resultados — preço novo não serve
resumo velho). Hit devolve `fonte: "need_cache"` sem chamar a IA e incrementa
`hits`; miss chama a IA e grava a resposta com TTL
(`NEED_CACHE_TTL_SEGUNDOS`, defeito 86400 = 24 h; 0 desliga). Resumo local
nunca entra no cache. Acesso PostgREST com `SUPABASE_URL` +
`SUPABASE_SERVICE_ROLE_KEY` em secrets do Worker (a tabela não tem leitura
pública); sem configuração ou com erro, segue para a IA como se não existisse.

Gestor de provedores (`src/gestor-provedores.js`, ver
`docs/gestor-provedores.md`): nós somos o provedor da app web. Ordem por
defeito **Groq → Kafox → OpenRouter** em **corrida com atraso** (o seguinte
só entra se o anterior não responder em ~3 s ou falhar — sem desperdiçar
créditos gratuitos), cooldown após 429/5xx/timeout, quota diária conhecida
respeitada e contabilidade de uso. Registo editável no Payload →
`ai_providers` no Supabase (migração 0010, por aplicar); sem ela valem os
defeitos do código. Se nenhum responder — ou não houver chave, ou não houver
candidatos — `fonte` passa a `"local"` e o resumo é determinístico
(`resumoLocal` do pacote de busca). A pessoa recebe sempre resposta útil,
nunca um erro seco por causa da IA.

### `POST /api/vetorial`
Proxy do Upstash Vector. Com texto usa `/query-data` (índice com modelo de
embeddings, ex.: BGE_M3); com vetor usa `/query`.
```json
{ "texto": "arroz barato perto do Kilamba", "topK": 10, "filtro": "categoria = 'alimentacao'" }
```
Resposta: `{ "ok": true, "resultados": [{ "id", "score", "metadata", "data" }] }`
(o vetor de cada item não é devolvido). Sem configuração: `503` com mensagem
simples em português.

### `POST /api/assistente/chat` e `GET /api/assistente/estado`
Backend da ligação Samantha ↔ plataforma para a app instalada
(baixar, instalar e conversar, sem chaves para a pessoa; ligar a conta
ChatGPT/Gemini própria é opcional e não passa por aqui). Ambas exigem
sessão Supabase Auth: `Authorization: Bearer <token da sessão>` — o
Worker valida o token em `GET {SUPABASE_URL}/auth/v1/user` com a
service_role só do lado do Worker. Sem token/token inválido → `401`;
sem `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` no Worker → `503`
("a conta ainda não está ligada"). Token e conversa nunca vão para
logs nem para a base de dados.

Chat — pedido:
```json
{
  "mensagens": [
    { "role": "user", "content": "Ajuda-me a planear o dia." }
  ],
  "nomeAssistente": "Samantha",
  "tom": "natural"
}
```
`mensagens`: 1–20 itens `user`/`assistant`, cada um ≤ 4000 caracteres,
a última tem de ser `user`; papel `system` do cliente é recusado (o
system prompt é nosso: nome variável saneado, português simples, tom
por lista branca `natural|direto|caloroso|formal|divertido|calmo` e
limites honestos — este chat conversa/ajuda, não executa ações no
aparelho; isso é a app instalada/Pi). `nomeAssistente`/`tom` são
opcionais: sem eles vale o perfil guardado, sem perfil os defeitos.
Resposta:
```json
{ "ok": true, "resposta": "…", "provedor": "groq", "modelo": "…",
  "quota": { "limite": 30, "usadas": 3, "restantes": 27, "fonteQuota": "supabase" } }
```
A IA vem do gestor de provedores (Groq → Kafox → OpenRouter em corrida
com atraso). Nenhum provedor responde → `502` honesto, sem resposta
inventada. Quota por utilizador/dia (dia de Luanda): defeito
`ASSISTENTE_QUOTA_DIARIA_DEFEITO` (30), sobreponível por utilizador em
`assistant_profiles.quota_diaria`; uso contado dos sucessos em
`assistant_usage_events` (só utilizador/provedor/modelo/sucesso/
latência, sem conteúdo). Quota esgotada → `429` com `quota.restantes:
0`, sem chamar a IA. **Sem a migração 0011 aplicada** (ou Supabase em
baixo), a quota cai para contador em memória do isolate + limite do
env e `quota.fonteQuota` passa a `"memoria"` — a app deve mostrar a
quota como aproximada nesse caso.

Estado — resposta:
```json
{ "ok": true,
  "utilizador": { "id": "…", "email": "…" },
  "perfil": { "nomeAssistente": "Samantha", "tom": "natural", "plano": "gratis" },
  "quota": { "limite": 30, "usadas": 7, "restantes": 23, "fonteQuota": "supabase" },
  "ordemProvedores": ["groq", "kafox", "openrouter"] }
```
(`perfil.plano` é `null` enquanto a 0011 não estiver aplicada.)

> **Por ir ao ar (aguarda aprovação de Samuel em lote):** aplicar a
> migração `supabase/migrations/0011_assistente_contas.sql` (pronta,
> não aplicada) e fazer deploy deste Worker com as origens Tauri
> (`tauri://localhost`, `http://tauri.localhost`) já no
> `ALLOWED_ORIGINS` do `wrangler.toml`. Até lá, nada disto está no ar.

### Erros
Sempre `{ "ok": false, "erro": { "codigo": "…", "mensagem": "…" } }`, em
português simples, sem detalhes internos. (Os `429`/`502` da assistente
juntam ainda o objeto `quota`.)

## Configuração

Segredos (produção): `npx wrangler secret put <NOME>` para
`OPENROUTER_API_KEY`, `GROQ_API_KEY`, `KAFOX_API_KEY`,
`UPSTASH_VECTOR_REST_URL`, `UPSTASH_VECTOR_REST_TOKEN`.
Local: copiar `.dev.vars.example` para `.dev.vars` (está no `.gitignore`).

Variáveis não secretas em `wrangler.toml` `[vars]`:
`ALLOWED_ORIGINS` (CORS; defeito só `localhost:4321` — pôr o domínio real do
Pages antes de lançar; já inclui as origens Tauri da app da assistente),
`RATE_LIMIT_POR_MINUTO` (defeito 100, como em
`seguranca_plataforma.md`), `ASSISTENTE_QUOTA_DIARIA_DEFEITO` (defeito 30
mensagens/dia por utilizador), `CACHE_TTL_SEGUNDOS` (300),
`CACHE_VETORIAL_TTL_SEGUNDOS` (60), `OPENROUTER_MODEL`, `GROQ_MODEL`,
`KAFOX_MODEL` (defeito `kafox-free`, confirmado 2026-12-22) + `KAFOX_BASE_URL`.
Segredos da assistente: os mesmos `SUPABASE_URL` +
`SUPABASE_SERVICE_ROLE_KEY` do need_cache/gestor (já no Worker).

## Segurança e limites conhecidos

- CORS restrito à lista configurada; origem fora da lista → `403`.
- Rate limit por IP em memória do isolate (janela de 1 min) → `429` +
  `Retry-After`. **Limitação:** cada isolate tem a sua contagem; em produção
  juntar uma regra de Rate Limiting/WAF da Cloudflare à frente do Worker.
- Validação no servidor: JSON ≤ 64 KB, pergunta 2–300 caracteres, ≤ 50
  candidatos, números/coordenadas dentro de limites, campos saneados por
  lista branca.
- Prompt: pergunta e candidatos são dados não confiáveis, vão delimitados e
  a instrução do sistema manda ignorar ordens dentro deles e não inventar
  preços/lojas. Ainda assim, tratar o resumo da IA como texto para mostrar,
  nunca como dados para executar.
- Cache (Cache API): só respostas boas; a chave inclui pergunta + preço/stock/
  distância dos resultados, por isso mudanças de preço invalidam naturalmente.
  Cabeçalho `x-cache: HIT|MISS` para depurar.
- Logs: só evento + provedor/estado/rota. Sem chaves, sem pergunta, sem IP.
- Busca pública anónima (como definido): rate limit + CORS são a barreira.
  O chat da assistente (`/api/assistente/*`) exige sessão Supabase Auth
  validada no Worker e tem quota diária por utilizador; CORS permite o
  cabeçalho `authorization` só nas origens da lista (inclui Tauri).

## Testes e desenvolvimento

```bash
npm test          # node --test, sem rede nem chaves (fetch/cache falsos)
npm run dev       # npx wrangler dev (precisa de .dev.vars para IA real)
```

Deploy **não** foi feito nesta entrega. Quando for altura:
`npx wrangler deploy` depois de definir secrets e `ALLOWED_ORIGINS`.
