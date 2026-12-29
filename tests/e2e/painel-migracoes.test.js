// Regressão 2026-12-29: o painel Payload no Render abria o login e criava
// o primeiro admin, mas depois dava "This page couldn't load" — coleção
// Provedores de IA, campo videoUrl e coluna _objectkey (plugin de fotos)
// entraram no código DEPOIS da migração inicial e sem migração nova, por
// isso o Postgres de produção não tinha essas tabelas/colunas
// (/api/businesses e /api/media davam 500). Este teste garante que a
// última migração versionada cobre o schema atual do painel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pastaMigracoes = path.join(raiz, "apps/cms-payload/src/migrations");

function ultimoSnapshot() {
  const snapshots = readdirSync(pastaMigracoes)
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.ok(snapshots.length > 0, "sem snapshots de migração do Payload");
  return JSON.parse(readFileSync(path.join(pastaMigracoes, snapshots.at(-1)), "utf8"));
}

test("migração do painel cobre ai_providers, video_url e _objectkey", () => {
  const snapshot = ultimoSnapshot();
  const tabelas = snapshot.tables ?? {};
  const nomes = Object.keys(tabelas);
  const temTabela = (sufixo) => nomes.some((n) => n.endsWith(sufixo));
  const temColuna = (sufixoTabela, coluna) =>
    nomes
      .filter((n) => n.endsWith(sufixoTabela))
      .some((n) => coluna in (tabelas[n].columns ?? {}));

  assert.ok(temTabela(".ai_providers"), "falta tabela ai_providers na migração");
  assert.ok(temColuna(".businesses", "video_url"), "falta businesses.video_url");
  assert.ok(temColuna(".media", "_objectkey"), "falta media._objectkey (plugin de fotos)");
});

test("index.ts regista todas as migrações da pasta", () => {
  const index = readFileSync(path.join(pastaMigracoes, "index.ts"), "utf8");
  for (const ficheiro of readdirSync(pastaMigracoes).filter((f) => f.endsWith(".ts") && f !== "index.ts")) {
    assert.ok(index.includes(ficheiro.replace(".ts", "")), `migração ${ficheiro} fora do index.ts`);
  }
});
