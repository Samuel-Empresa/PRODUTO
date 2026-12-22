# @produto/procura

Procura sem resposta → **prioridades de captura** de negócios. Pega no
histórico de buscas (`search_history`: `query`, `resultados`,
`created_at` — a tabela não tem bairro nem categoria) e diz o que as
pessoas procuram e não encontram, para ligar a captura de negócios
(`docs/captura-negocios.md` §6) a dados reais em vez de palpites.

- **Normalização PT-AO** reutiliza `@produto/busca` (import relativo,
  como `packages/dono`): `celular`/`fone` → `telemovel`, bairro extraído
  da frase ("corte de cabelo no Cazenga"), preço/quantidade/genéricos
  fora dos termos.
- **Só procura por satisfazer**: buscas com mais de
  `MAX_RESULTADOS_FRACO` (2) resultados são excluídas; sem resultado
  pesa o dobro de poucos resultados.
- **Privacidade**: nunca devolve consultas individuais nem texto
  original — só agregados por termo normalizado + bairro, e grupos com
  menos de `MINIMO_PRIVACIDADE` (3) buscas ficam ocultos (o resumo só
  conta quantos). Emails/URLs/telefones escritos na consulta são
  apagados antes de normalizar. A leitura de `search_history` continua
  só-admin por RLS; esta camada garante que mesmo o admin trabalha com
  agregados.
- **Ranking explicável** (`pontuarGrupo`): pontos + motivos em
  português — sem resultado ×2, poucos ×1, recência (7/30 dias),
  prioridade de captura da categoria (§6 do guião; farmácia/saúde fica
  fora nesta fase, sem bónus e com aviso na sugestão).
- **Saída** (`prioridadesCaptura`): `prioridades` (termo, bairro,
  categoria, contagens, última procura, pontos, motivos, sugestão de
  tipo de negócio a captar), `porCategoria`, `porBairro` e `resumo`
  (consideradas/excluídas/inválidas/ocultas por privacidade).

Usado por: página **Estatísticas** do admin (`apps/admin`), secção
"Prioridades de captura". Em modo demo usa buscas fictícias marcadas;
com Supabase ligado lê `search_history` (precisa da anon key + login
admin — ver `PROGRESSO.md`).

Testes: `npm test` aqui, ou a suite da raiz (`npm test` em
`~/workspace/produto`).
