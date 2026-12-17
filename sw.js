/* AgroLayout — service worker (v62)
   - guarda o app no aparelho: depois de abrir uma vez com internet, abre sem internet
   - busca a versão nova quando há sinal (espera até 4 s; sem resposta, usa a guardada)
   - guarda as imagens de satélite vistas ou baixadas em "Modo Offline" */
const VER = 'agrolayout-app-v62';
const TILES = 'agrolayout-tiles-v1';
const APP = ['./', './index.html', './manifest.json',
  './icon-192-any.png', './icon-512-any.png', './icon-192-maskable.png', './icon-512-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VER)
      .then(c => Promise.all(APP.map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== VER && k !== TILES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* o mapa pede o mesmo tile em servidores diferentes (mt0…mt3, a/b/c): guarda com um nome só */
function chaveTile(url) {
  let m = url.match(/^https:\/\/mt\d\.google\.com\/vt\/(.*)$/);
  if (m) return 'https://mt0.google.com/vt/' + m[1];
  m = url.match(/^https:\/\/[abc]\.tile\.openstreetmap\.org\/(.*)$/);
  if (m) return 'https://a.tile.openstreetmap.org/' + m[1];
  return null;
}
function comPrazo(p, ms) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('sem resposta')), ms);
    p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); falha(e); });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  const chave = chaveTile(url);
  if (chave) {
    e.respondWith(caches.open(TILES).then(c => c.match(chave).then(salvo => salvo ||
      fetch(req).then(res => {
        if (res.ok || res.type === 'opaque') c.put(chave, res.clone());   // tiles vêm como "opaque"
        return res;
      }).catch(() => new Response('', {status: 503}))
    )));
    return;
  }

  if (new URL(url).origin !== self.location.origin) return;   // Google Drive e outros: sem interferência

  e.respondWith(
    comPrazo(fetch(req), 4000)
      .then(res => {
        if (res.ok) { const cp = res.clone(); caches.open(VER).then(c => c.put(req, cp)); }
        return res;
      })
      .catch(() => caches.match(req, {ignoreSearch: true}).then(salvo => salvo ||
        (req.mode === 'navigate' ? caches.match('./index.html') : new Response('', {status: 503}))))
  );
});
