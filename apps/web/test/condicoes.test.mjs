import { test } from "node:test";
import assert from "node:assert/strict";
import {
  esconderPromocoesExpiradas, prazoPromocao, promocaoAtiva,
  textoPrazoPromocao,
} from "../src/lib/condicoes.ts";

// Condições do dono (entrega/garantia/promoção): a promoção é a única
// com lógica — ativa até ao prazo, sem prazo mostra-se, expirada some.

const AGORA = new Date("2026-12-23T17:00:00Z"); // 18h em Luanda

test("condicoes: sem texto não há promoção", () => {
  assert.equal(promocaoAtiva(undefined, undefined, AGORA), false);
  assert.equal(promocaoAtiva("", undefined, AGORA), false);
  assert.equal(promocaoAtiva("   ", "2027-01-01T00:00:00Z", AGORA), false);
});

test("condicoes: promoção sem prazo está ativa e sem data inventada", () => {
  assert.equal(promocaoAtiva("Arroz com desconto", undefined, AGORA), true);
  assert.equal(promocaoAtiva("Arroz com desconto", null, AGORA), true);
  assert.equal(textoPrazoPromocao(undefined), null);
});

test("condicoes: prazo futuro ativa, prazo passado expira", () => {
  assert.equal(promocaoAtiva("Promo", "2026-12-31T23:59:59Z", AGORA), true);
  assert.equal(promocaoAtiva("Promo", "2026-12-23T17:00:00Z", AGORA), true);
  assert.equal(promocaoAtiva("Promo", "2026-12-20T00:00:00Z", AGORA), false);
});

test("condicoes: prazo ilegível conta como sem prazo (texto do dono fica)", () => {
  assert.equal(prazoPromocao("para a semana"), null);
  assert.equal(promocaoAtiva("Promo", "para a semana", AGORA), true);
  assert.equal(textoPrazoPromocao("para a semana"), null);
});

test("condicoes: prazo legível em português, dia de Luanda", () => {
  assert.equal(textoPrazoPromocao("2026-12-31T10:00:00Z"), "até 31 de dezembro");
  // 23:30 UTC já é dia 1 em Luanda (UTC+1).
  assert.equal(textoPrazoPromocao("2026-12-31T23:30:00Z"), "até 1 de janeiro");
  assert.equal(textoPrazoPromocao("2027-03-05T10:00:00Z"), "até 5 de março");
});

test("condicoes: cliente esconde só as expiradas", () => {
  const mk = (ate) => {
    const el = { dataset: { promocaoAte: ate }, removido: false };
    el.remove = () => { el.removido = true; };
    return el;
  };
  const expirada = mk("2026-12-20T00:00:00Z");
  const valida = mk("2026-12-31T00:00:00Z");
  const semPrazo = { dataset: {}, removido: false, remove() { this.removido = true; } };
  const ilegivel = mk("lixo");
  const raiz = { querySelectorAll: () => [expirada, valida, semPrazo, ilegivel] };
  esconderPromocoesExpiradas(raiz, AGORA);
  assert.equal(expirada.removido, true);
  assert.equal(valida.removido, false);
  assert.equal(semPrazo.removido, false);
  assert.equal(ilegivel.removido, false);
});
