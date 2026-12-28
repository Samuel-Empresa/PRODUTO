import test from "node:test";
import assert from "node:assert/strict";
import { linkPublicoSeguro } from "../src/lib/links.ts";

test("links do dono: só http(s) válido vira link público", () => {
  assert.equal(linkPublicoSeguro("https://exemplo.ao/termos"), "https://exemplo.ao/termos");
  assert.equal(linkPublicoSeguro(" http://exemplo.ao/reclamacoes "), "http://exemplo.ao/reclamacoes");
  assert.equal(linkPublicoSeguro("javascript:alert(1)"), null);
  assert.equal(linkPublicoSeguro("data:text/html,ola"), null);
  assert.equal(linkPublicoSeguro("https://user:pass@exemplo.ao/"), null);
  assert.equal(linkPublicoSeguro("exemplo.ao/termos"), null);
  assert.equal(linkPublicoSeguro(""), null);
  assert.equal(linkPublicoSeguro(null), null);
});
