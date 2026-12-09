// Application installable et utilisable hors ligne.
// - Pages : réseau d'abord, la dernière version reste disponible hors ligne.
// - Fichiers du site (scripts, styles, polices, cartes) : servis depuis le cache, mis à jour en arrière-plan.
// - API : seules la session et les données (lecture) sont gardées, pour ouvrir l'app hors ligne avec les dernières données reçues ;
//   les modifications demandent la connexion. Le cache des données est vidé à la déconnexion.
const SITE = 'cercles-site-v2', API = 'cercles-api';
const BASE = new URL('./', self.location).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SITE).then(c => c.addAll([BASE, BASE + 'manifest.webmanifest', BASE + 'icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cercles-site-') && k !== SITE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const networkFirst = async (req, cacheName, key = req) => {
  const c = await caches.open(cacheName);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(key, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(key, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
};
const staleWhileRevalidate = async req => {
  const c = await caches.open(SITE), hit = await c.match(req, { ignoreVary: true });
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
};

// La page envoie la liste des fichiers déjà chargés (scripts, styles, polices, cartes) pour qu'ils soient gardés dès la première visite.
self.addEventListener('message', e => {
  const urls = (e.data?.garder || []).filter(u => typeof u === 'string' && u.startsWith(BASE) && !u.includes('/api/'));
  if (urls.length) e.waitUntil(caches.open(SITE).then(c => Promise.all(urls.map(u => c.match(u, { ignoreVary: true }).then(hit => hit || c.add(u).catch(() => {}))))));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(BASE)) return;
  if (url.pathname.endsWith('/api/index.php')) {
    const a = url.searchParams.get('a');
    if (a === 'session' || a === 'data') e.respondWith(networkFirst(req, API));
    return; // le reste de l'API : toujours le réseau
  }
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, SITE, BASE)); return; }
  e.respondWith(staleWhileRevalidate(req));
});
