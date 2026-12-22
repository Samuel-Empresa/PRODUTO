# @produto/dono

Lógica da área do dono do negócio (`apps/dono`), sem dependências além
de `@produto/registo` (import relativo, para os testes da raiz correrem
sem install prévio):

- **Isolamento**: `negociosDoDono`, `negocioDoDono`, `produtoDoDono` —
  espelho em JS da RLS `owner_id = auth.uid()` (migrações 0001–0003).
- **Anti-auto-aprovação**: payloads por lista branca
  (`payloadEdicaoNegocio`, `payloadNovoNegocio`, `payloadProduto`)
  nunca levam `status`, `ativo` do negócio, `moderado_*`,
  `motivo_recusa`, `is_exemplo` nem `owner_id` de outro; o trigger
  `proteger_moderacao()` impõe o mesmo no servidor.
- **Validação**: `validarEdicaoNegocio`, `validarNovoNegocio` (reutiliza
  `validarRegisto`), `validarProdutoDono` (preço e categoria
  obrigatórios) — erros por campo em português simples.
- **Demo**: estado fictício com dois donos e operações puras
  (`demoGuardarNegocio/Produto`, `demoCriarNegocio`,
  `demoApagarProduto`) que recusam tocar no que não é do dono.

Testes: `npm test` aqui, ou a suite da raiz (`npm test` em
`~/workspace/produto`).
