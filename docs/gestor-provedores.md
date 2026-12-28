# Gestor de provedores de IA — nós somos o provedor

Decisão de Samuel (2026-12-28): aprender com o FreeLLMAPI e aplicar na
plataforma, sem depender dele. A app web fala só com o nosso Worker
(`catalogo-worker`); atrás dele, gerimos os provedores de IA como
fornecedores — ordem, modelos, quotas gratuitas, saúde e fallback.

## O que aprendemos do FreeLLMAPI (e o que não copiámos)

O FreeLLMAPI (tashfeenahmed/freellmapi, MIT) junta os planos gratuitos de
muitos provedores atrás de um único endereço compatível com OpenAI, com
painel de chaves, cadeia de fallback reordenável, failover com cooldown
quando um provedor devolve 429/5xx/timeout e contabilidade de uso por
chave contra os limites gratuitos.

Aplicámos os **conceitos**, com implementação nossa no Worker + Payload:

| Conceito FreeLLMAPI | Na nossa plataforma |
|---|---|
| Endpoint único | A app só chama o nosso Worker (`/api/busca-ia`, `/api/foto-busca`, `/api/vetorial`) |
| Painel de chaves/fallback | Coleção **Provedores de IA** no Payload (só equipa interna) |
| Fallback reordenável | Prioridade por provedor/função, editável sem código |
| Cooldown em 429/5xx/timeout | Cooldown no Worker (429: 5 min ou `Retry-After`; 5xx/timeout: 60 s; rede: 30 s) |
| Uso por chave vs quotas | Eventos de uso + quota diária conhecida; provedor esgotado é saltado |
| Catálogo de provedores gratuitos | Cerebras, Mistral e Cloudflare Workers AI registados como candidatos desativados |

Não copiámos código nem instalámos o FreeLLMAPI porque ele se declara
para **experimentação pessoal, utilizador único, localhost — não
produção**. Também não chamamos todos os provedores ao mesmo tempo:
isso gastaria créditos gratuitos em cada um. Em vez disso fazemos
**corrida com atraso**: o primeiro entra sozinho; o seguinte só entra se
o anterior não responder em ~3 s ou falhar. Quem responde primeiro
ganha e os outros são cancelados.

## Arquitetura

```
App web ──► Worker catalogo-worker ──► Groq ──► Kafox ──► OpenRouter
                 │  (corrida com atraso, cooldown, quota, cache,
                 │   validação anti-invenção, resumo local de reserva)
                 ├─ lê registo: Supabase ai_providers (cache 60 s)
                 └─ regista uso: Supabase ai_provider_events
Payload (equipa) ── grava registo ──► Supabase ai_providers
Payload (topo)   ◄── saúde/uso ────── Supabase ai_provider_events
```

- **Chaves só no Worker** (env/secrets). O registo guarda apenas o
  **nome da variável** (ex.: `GROQ_API_KEY`), nunca o valor.
- **Endereços fixos no código** por slug conhecido
  (`apps/worker/src/gestor-provedores.js`): uma linha de configuração
  adulterada nunca desvia uma chave para outro sítio; slug desconhecido
  é ignorado.
- **Eventos sem dados pessoais**: provedor, função, modelo,
  sucesso/falha, estado HTTP, tipo de erro e latência. Sem perguntas,
  respostas, fotos nem chaves.
- **Sem a migração 0010**, o Worker usa a configuração por defeito do
  código (Groq → Kafox → OpenRouter, atraso 3 s) e não regista eventos.
  A app nunca parte por causa do gestor.
- Prazo total: 25 s no Worker (a página espera 30 s); depois disso cai
  para o resumo local do catálogo, com rótulo honesto.

## Quotas conhecidas (não inventar)

| Provedor | Quota conhecida | Nota |
|---|---|---|
| OpenRouter `:free` | 50 pedidos/dia | Registado 2026-12-21; é a única quota em pedidos que confirmámos |
| Groq | desconhecida | Limites por modelo/minuto; quota diária fica vazia até confirmar |
| Kafox | desconhecida em pedidos | Anuncia tokens/dia, não pedidos |
| Upstash Vector | desconhecida | Embeddings BGE_M3; registo só para visibilidade |

Só se salta um provedor por quota quando ela é conhecida **e** a
contabilidade do dia (dia de Luanda) a mostra esgotada.

## Adicionar um provedor novo

1. Criar a conta no provedor e gerar a chave (Samuel/equipa).
2. Pôr a chave **só no Worker** como secret com o nome esperado
   (ex.: `CEREBRAS_API_KEY`) — nunca no chat, no Payload ou no repo.
3. Se o slug ainda não existir em `PROVEDORES_CONHECIDOS`
   (`apps/worker/src/gestor-provedores.js`), adicionar a definição
   (endereço fixo + variável + modelo por defeito) e fazer deploy.
4. No Payload → **Provedores de IA**: ativar o registo (ou criar),
   confirmar modelo/prioridade/quota conhecida e gravar. Em ≤60 s o
   Worker passa a usá-lo na rota.
5. Ver no topo do painel se pedidos/sucessos/latência aparecem.

Candidatos já registados e desativados: Cerebras, Mistral e Cloudflare
Workers AI (este precisa também de `CLOUDFLARE_ACCOUNT_ID` no Worker).

## Pendente de Samuel

1. **Aprovar as migrações 0009 + 0010 em lote** para serem aplicadas no
   Supabase. Até lá: registo editável no Payload local, mas o Worker
   segue com os defeitos do código e sem contabilidade persistente.
2. **Conta Render** (adiada) para o Payload ficar no ar e gerir isto na
   GUI sem depender do computador local.
3. Converter as chaves do Worker de texto simples para **Secret**
   (guia em `docs/guia-secrets-cloudflare.md`) — continua pendente.
