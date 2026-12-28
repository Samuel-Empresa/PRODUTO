# @produto/planos

Planos, subscrições e pagamentos — bases do **Open SaaS**
(wasp-lang/open-saas, MIT) adaptadas a Angola. Ver
`docs/open-saas-adaptacao.md` para o mapa completo e o que ainda
exige código/decisão.

- **Planos**: `gratis` (base para sempre), `destaque` (anúncio na
  busca), `ia-pro` (destaque + assistente IA do dono). Preços pagos
  `null` = por decidir por Samuel; o admin define no ecrã de planos
  (tabela `plans`). Nenhum preço inventado vira cobrança.
- **Entitlements**: limites de produtos/fotos, nível de destaque,
  selo, IA. Só valem com subscrição ativa; senão cai para o grátis —
  o negócio nunca desaparece do catálogo por falta de pagamento.
- **Subscrição do negócio** (não do utilizador): estados
  `pendente_pagamento | ativa | expirada | cancelada`, com
  `cancela_no_fim` a manter acesso até ao fim do período pago.
- **Pagamentos agnósticos**: manual Multicaixa Express/transferência
  com referência `PROD-AAAAMMDD-XXXXXX` e confirmação do admin num
  clique (agora); Multicaixa GPO/referência, Stripe e Polar como
  adaptadores futuros que produzem eventos normalizados
  (`aplicarEventoProvedor`, idempotente por id do evento).
- **Papéis**: `admin` / `moderador` / `dono` (`src/roles.js`); a
  segurança a sério é RLS (migração 0008), isto é para a interface.

Usado por: ecrã Planos do admin (`apps/admin/app/planos`).
Testes: `npm test` aqui ou na raiz.
