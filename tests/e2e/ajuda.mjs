// Ajuda dos testes E2E locais: servidor estático sobre o build (dist/)
// do frontend Astro. Sem browser real, sem rede externa, sem dependências.
//
// Se dist/ não existir (ou E2E_BUILD=1), corre o build primeiro.
import { createServer } from "node:http";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
export const DIST = join(RAIZ, "apps/web/dist");

export function garantirBuild() {
  // E2E é determinístico com dados de exemplo: se o dist/ atual foi
  // construído com dados reais do Supabase (sem marcador), reconstrói
  // sem as variáveis públicas para usar o catálogo fictício.
  const marcador = join(DIST, ".e2e-exemplo");
  if (process.env.E2E_BUILD !== "1" && existsSync(marcador)) return;
  // Os ficheiros de teste correm em paralelo: só um faz o build (lock por
  // directório, atómico), os outros esperam e reutilizam o dist/.
  const lock = join(RAIZ, "tests/e2e/.build-lock");
  const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  for (let tentativa = 0; tentativa < 600; tentativa++) {
    try {
      mkdirSync(lock);
    } catch {
      dormir(200);
      if (existsSync(marcador) && !existsSync(lock)) return;
      continue;
    }
    try {
      if (process.env.E2E_BUILD === "1" || !existsSync(marcador)) {
        execSync("npm run build", {
          cwd: join(RAIZ, "apps/web"),
          stdio: "pipe",
          env: { ...process.env, PUBLIC_SUPABASE_URL: "", PUBLIC_SUPABASE_ANON_KEY: "" },
        });
        execSync(`touch ${JSON.stringify(marcador)}`);
      }
      return;
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }
  throw new Error("timeout à espera do build para os testes E2E");
}

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

/** Arranca servidor estático em porta livre; devolve { base, fechar }. */
export async function servirDist() {
  garantirBuild();
  const servidor = createServer((req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let ficheiro = normalize(join(DIST, caminho));
    if (!ficheiro.startsWith(DIST)) return res.writeHead(403).end();
    if (existsSync(ficheiro) && statSync(ficheiro).isDirectory()) {
      ficheiro = join(ficheiro, "index.html");
    }
    if (!existsSync(ficheiro)) return res.writeHead(404).end("não encontrado");
    res.writeHead(200, { "content-type": TIPOS[extname(ficheiro)] ?? "application/octet-stream" });
    res.end(readFileSync(ficheiro));
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const { port } = servidor.address();
  return {
    base: `http://127.0.0.1:${port}`,
    fechar: () => new Promise((r) => servidor.close(r)),
  };
}

export async function obter(base, caminho) {
  const res = await fetch(`${base}${caminho}`);
  return { status: res.status, html: await res.text() };
}

/** Todos os href de um HTML. */
export function hrefs(html) {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
}

/** Links wa.me de um HTML, já com a mensagem descodificada. */
export function linksWhatsApp(html) {
  return hrefs(html)
    .filter((h) => h.startsWith("https://wa.me/"))
    .map((h) => {
      const url = new URL(h);
      return {
        href: h,
        numero: url.pathname.slice(1),
        mensagem: url.searchParams.get("text") ?? "",
      };
    });
}

export function catalogoExemplo() {
  const json = JSON.parse(
    readFileSync(join(RAIZ, "apps/web/src/data/catalogo-exemplo.json"), "utf8"),
  );
  return json.negocios;
}
