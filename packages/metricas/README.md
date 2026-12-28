# @produto/metricas

Métricas simples para o **dono do negócio** (US-012/US-013): quantas
pessoas viram a página do negócio e quantas tocaram em "Conversar
WhatsApp".

- **Evento** = só `{ business_id, tipo, created_at }`, com
  `tipo` ∈ `whatsapp | visualizacao`. Sem IP, user-agent, cookie,
  identificador de pessoa/dispositivo nem localização — nem na tabela
  (`supabase/migrations/0005_metricas_negocio.sql`), nem aqui: campos
  extra são ignorados e a saída são só contagens agregadas.
- **Saída** (`agregarMetricas` / `metricasDoNegocio`): por negócio,
  totais e janelas de **7 e 30 dias** por tipo, mais série diária dos
  últimos 30 dias (dias sem eventos a zero). Dias de calendário de
  Luanda (UTC+1).
- **Rejeição**: tipo desconhecido, `business_id` vazio, data ilegível
  ou no futuro não contam; o resumo diz quantos foram rejeitados.
- **Demo**: `eventosDemoMetricas(ids)` gera eventos fictícios
  determinísticos para o modo demo da área do dono (marcados na
  interface, nunca gravados).

Usado por: área do dono (`apps/dono`), secção "Como está o teu
negócio". O registo dos eventos é feito pela app pública
(`apps/web/src/lib/metricas.ts`, fire-and-forget); a leitura real
depende da migração 0005 aplicada e da sessão do dono (RLS).

Testes: `npm test` aqui, ou a suite da raiz (`npm test` em
`~/workspace/produto`).
