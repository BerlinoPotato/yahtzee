// This worker controls only offline.html. Never cache a game API or account response.
const cachePrefix = 'yahtzee-solo:' + self.registration.scope + ':';
const releaseCache = cachePrefix + 'development-0.30.0';
// Replaced during publication; recovery must use bytes from this release.
const integrityByFile = {};
const files = [
  'js/language.js', 'js/language-ui.js', 'js/thai.js', 'js/thai-font.js',
  'round-ui.js', 'round-ui.css', 'round-audio.js', 'offline.html', 'offline-ui.js', 'offline-ui.css', 'offline-game.js', 'offline-install.js', 'offline-profile.js', 'offline-profile.css', 'offline-placement.js',
  'offline.webmanifest', 'offline-icon-192.png', 'offline-icon-512.png',
  'yahtzee-app-192.png', 'yahtzee-app-512.png', 'yahtzee-maskable-512.png', 'yahtzee-touch-180.png', 'yahtzee-favicon-32.png',
  'style.css', 'online.css', 'dice-table.css', 'dice-focus.css', 'podium.css',
  'dice-focus.js', 'dice-table.js', 'dice-scene.js', 'dice-model.js', 'dice-audio.js', 'dice-bounce.mp3', 'yahtzee-shout.wav',
  'client-state.js', 'profile.js', 'views.js', 'firebase-model.js', 'podium.js', 'lobby.js',
  'js/html.js', 'js/robot-strategy.mjs', 'js/dice-scoring.mjs', 'js/dice-sets.mjs', 'js/score-compare.js'
];
const allowed = new Set(files.map(file => new URL(file, self.location.href).href));
function assetRequest(url) {
  const file = url.slice(new URL('.', self.location.href).href.length);
  return new Request(url, {cache:'reload', credentials:'omit', integrity:integrityByFile[file] || ''});
}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(releaseCache).then(cache =>
    cache.addAll([...allowed].map(assetRequest))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== releaseCache) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'verify-offline' || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(releaseCache);
      const present = new Set((await cache.keys()).map(request => request.url));
      const missing = [...allowed].filter(url => !present.has(url));
      if (missing.length) {
        await cache.addAll(missing.map(assetRequest));
      }
      event.ports[0].postMessage(true);
    } catch {
      event.ports[0].postMessage(false);
    }
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (allowed.has(url.href)) {
    event.respondWith(caches.open(releaseCache).then(async cache =>
      (await cache.match(url.href)) || fetch(assetRequest(url.href))));
  }
});
