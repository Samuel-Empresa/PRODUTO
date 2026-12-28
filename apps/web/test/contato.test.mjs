import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarTelefone, telefoneDoNegocio } from "../src/lib/contato.ts";

// Telefone alternativo do dono na web pública: antes caía fora do
// mapeamento e quem não usa WhatsApp não tinha como ligar.

test("contato: telemóvel angolano com e sem indicativo", () => {
  for (const v of ["923 456 789", "+244923456789", "00244 923-456-789", "244923456789"]) {
    const t = normalizarTelefone(v);
    assert.equal(t.e164, "+244923456789", v);
    assert.equal(t.exibicao, "+244 923 456 789", v);
    assert.equal(t.link, "tel:+244923456789", v);
  }
});

test("contato: fixo de Luanda (2xx) também é telefone de voz", () => {
  const t = normalizarTelefone("+244 222 000 001");
  assert.equal(t.e164, "+244222000001");
  assert.equal(t.link, "tel:+244222000001");
});

test("contato: texto livre/inválido não vira contacto", () => {
  for (const v of ["", "  ", "liga-me", "12345", "+351912345678", "92345678", null, undefined, 923456789]) {
    assert.equal(normalizarTelefone(v), null, String(v));
  }
});

test("contato: mesmo número do WhatsApp não se duplica", () => {
  assert.equal(
    telefoneDoNegocio({ telefone: "923456789", whatsapp: "+244923456789" }),
    null,
  );
  const distinto = telefoneDoNegocio({ telefone: "222000001", whatsapp: "+244923456789" });
  assert.equal(distinto.e164, "+244222000001");
});

test("contato: sem WhatsApp, o telefone aparece na mesma", () => {
  assert.equal(telefoneDoNegocio({ telefone: "923456789" }).exibicao, "+244 923 456 789");
  assert.equal(telefoneDoNegocio({}), null);
});
