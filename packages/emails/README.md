# @produto/emails

E-mails transacionais em português + fila **outbox** (base Open SaaS:
e-mail por provedor; aqui sem provedor pago ainda).

- **Templates** (`renderizarEmail`): boas-vindas ao dono, negócio
  aprovado/recusado, pagamento pendente/confirmado, subscrição a
  expirar. Lista branca de campos — NIF/alvará/telefone nunca entram;
  HTML com escape.
- **Outbox** (`criarMensagemOutbox` + `processarOutbox`): a mensagem
  nasce com o facto que a causou (tabela `email_outbox`, migração
  0008), chave de idempotência por facto, retry com backoff
  (5→360 min) e estado `falhado` visível no admin após 5 tentativas.
- **Provedor injetável** `{ nome, enviar({para, assunto, texto, html}) }`:
  agora `criarProvedorLog()` (demo/dev, não envia nada);
  Resend/SMTP depois, sem mudar templates nem fila — exige conta,
  domínio verificado e decisão de Samuel.

Usado por: ecrã Planos → E-mails do admin (demo). Testes na raiz.
