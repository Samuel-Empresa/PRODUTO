/* PRODUTO (nome temporário) — service worker PWA, offline básico.
 *
 * Estratégia (leve, para telemóveis e dados móveis em Luanda):
 * - Shell (página inicial, offline, manifest, ícones): pré-cache no install.
 * - Navegações: rede primeiro; sem rede, cópia guardada; se não houver,
 *   página offline.
 * - Ficheiros estáticos do próprio site (JS/CSS/imagens): cache primeiro
 *   com actualização em segundo plano (stale-while-revalidate).
 * - Catálogo Supabase (GET .../rest/v1/businesses): rede primeiro e guarda
 *   a última resposta boa, para a busca continuar a funcionar offline com
 *   o último catálogo visto. Só leitura pública do catálogo.
 * - Nunca guarda: pedidos POST (busca IA, registo de buscas), WhatsApp,
 *   mapas nem qualquer outro serviço externo.
 * Sobe a versão do CACHE quando mudares o shell. */
const CACHE = 'produto-shell-v1';
const CACHE_CATALOGO = 'produto-catalogo-v1';
// Caminhos relativos ao âmbito do SW (funciona com base path ou subpasta).
const SHELL = [
  './',
  './offline.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      // Um ficheiro em falta não pode impedir a instalação do resto.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((nome) => nome !== CACHE && nome !== CACHE_CATALOGO)
            .map((nome) => caches.delete(nome)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function ehCatalogoSupabase(url) {
  return url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/businesses');
}

async function redePrimeiro(pedido, nomeCache, fallbackUrl) {
  const cache = await caches.open(nomeCache);
  try {
    const resposta = await fetch(pedido);
    if (resposta.ok) cache.put(pedido, resposta.clone());
    return resposta;
  } catch {
    const guardada = await cache.match(pedido, { ignoreSearch: true });
    if (guardada) return guardada;
    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw new Error('sem rede e sem cópia guardada');
  }
}

async function cachePrimeiro(pedido, evento) {
  const cache = await caches.open(CACHE);
  const guardada = await cache.match(pedido);
  const rede = fetch(pedido)
    .then((resposta) => {
      if (resposta.ok) cache.put(pedido, resposta.clone());
      return resposta;
    })
    .catch(() => guardada);
  if (guardada) {
    evento.waitUntil(rede.catch(() => {}));
    return guardada;
  }
  return rede;
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return; // POST (IA/registo) nunca passa por cache
  const url = new URL(pedido.url);

  if (ehCatalogoSupabase(url)) {
    evento.respondWith(redePrimeiro(pedido, CACHE_CATALOGO));
    return;
  }
  if (url.origin !== self.location.origin) return; // WhatsApp, mapas, etc.: directo

  if (pedido.mode === 'navigate') {
    evento.respondWith(redePrimeiro(pedido, CACHE, './offline.html'));
    return;
  }
  if (['script', 'style', 'image', 'font', 'manifest'].includes(pedido.destination)) {
    evento.respondWith(cachePrimeiro(pedido, evento));
  }
});
