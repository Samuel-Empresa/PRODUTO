// E2E (registo): página /registar/ servida do build + fluxo de validação
// completo sobre @produto/registo (o mesmo módulo que a página/admin usam):
// ficha válida nasce pendente e só publica após aprovação; fichas
// inválidas são recusadas com erro por campo, em português.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  validarRegisto,
  transicaoEstado,
} from "../../packages/registo/src/index.js";
import { servirDist, obter } from "./ajuda.mjs";

let servidor;
before(async () => { servidor = await servirDist(); });
after(async () => { await servidor?.fechar(); });

test("página /registar/: formulário com os campos da ficha", async () => {
  const { status, html } = await obter(servidor.base, "/registar/");
  assert.equal(status, 200);
  for (const campo of ["nome", "categoria", "bairro", "municipio", "whatsapp", "horario", "produto", "preco"]) {
    assert.ok(html.includes(`name="${campo}"`), `falta campo ${campo}`);
  }
  assert.match(html, /[Gg]rátis/);
});

const FICHA_VALIDA = {
  nome: "Mercearia Teste do Sapú",
  categoria: "Alimentar",
  bairro: "Sapú 2",
  municipio: "Kilamba Kiaxi",
  whatsapp: "923 456 789",
  horario: "Seg–Sáb 08h–20h",
  produto: "Arroz branco 1 kg",
  preco: "750",
};

test("ficha válida (Sapú/Kilamba Kiaxi) → pendente, WhatsApp normalizado, aprova para ativo", () => {
  const r = validarRegisto(FICHA_VALIDA);
  assert.equal(r.ok, true, JSON.stringify(r.erros));
  assert.equal(r.dados.whatsapp, "+244923456789");
  assert.equal(r.dados.status, "pendente");
  assert.equal(r.dados.ativo, false, "não publica sem aprovação");
  assert.equal(r.dados.produtoPrincipal.precoKz, 750);

  const aprovacao = transicaoEstado(r.dados.status, "aprovar");
  assert.deepEqual(aprovacao, { ok: true, estado: "ativo" });
  // E não dá para saltar a moderação:
  assert.equal(transicaoEstado("pendente", "suspender").ok, false);
});

test("fichas inválidas são recusadas com erro no campo certo", () => {
  const casos = [
    [{ ...FICHA_VALIDA, nome: "" }, "nome"],
    [{ ...FICHA_VALIDA, bairro: "" }, "bairro"],
    [{ ...FICHA_VALIDA, municipio: "Porto" }, "municipio"],
    [{ ...FICHA_VALIDA, whatsapp: "923 456" }, "whatsapp"], // curto
    [{ ...FICHA_VALIDA, whatsapp: "823 456 789" }, "whatsapp"], // não começa por 9
    [{ ...FICHA_VALIDA, preco: "-750" }, "preco"],
    [{ ...FICHA_VALIDA, preco: "" }, "preco"], // produto sem preço
    [{ ...FICHA_VALIDA, nif: "12345" }, "nif"],
    [{ ...FICHA_VALIDA, horario: "quando der" }, "horario"],
  ];
  for (const [ficha, campo] of casos) {
    const r = validarRegisto(ficha);
    assert.equal(r.ok, false, JSON.stringify(ficha));
    assert.ok(r.erros[campo], `esperava erro em ${campo}: ${JSON.stringify(r.erros)}`);
  }
});

test("NIF é opcional e, quando dado, válido nos dois formatos; nunca é exigido para publicar", () => {
  assert.equal(validarRegisto(FICHA_VALIDA).ok, true); // sem NIF
  assert.equal(validarRegisto({ ...FICHA_VALIDA, nif: "123456789" }).ok, true);
  assert.equal(validarRegisto({ ...FICHA_VALIDA, nif: "5001234567" }).ok, true);
});
