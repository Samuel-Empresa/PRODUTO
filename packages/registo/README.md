# @produto/registo

Validação partilhada do registo de negócios (apps/web `/registar/` e
apps/admin). Sem dependências, ESM puro.

- `validarRegisto(entrada)` → `{ ok, erros: {campo: msg}, dados }`.
  Obrigatórios (funcional US-010): nome, categoria, bairro, município
  (Luanda), WhatsApp. NIF e horário opcionais mas validados se dados.
  Produto principal e preço andam juntos. O registo nasce sempre
  `status: 'pendente'`, `ativo: false` — só o admin aprova.
- `validarNif` / `mascaraNif` — 9 dígitos (singular, doc segurança) ou
  10 dígitos começado por 5 (empresa). NIF nunca público
  (`business_private`); exibição mascarada `*****12`.
- `normalizarWhatsapp` — aceita `9xx xxx xxx`, `+244…`, `00244…`;
  devolve `+2449xxxxxxxx`. (Corrige a regex da doc, que tinha 8 dígitos.)
- `validarHorario` — texto simples (`Seg–Sáb 08h–20h`, `todos os dias
  07h–22h`, `24h`, `…, Dom fechado`) → estrutura p/ `businesses.horario`.
- `validarPrecoKz` / `formatarPrecoKz` — formato PT (`1.500,50`).
- `transicaoEstado(atual, acao)` — pendente→ativo/recusado,
  ativo→suspenso, suspenso→ativo, recusado→pendente.
- `validarProduto` — produto/serviço isolado (dashboard admin).

Testes: `npm test` (node --test).
