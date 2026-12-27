// Keeps the app working offline. It only ever touches its own app files:
// takes and notes are in IndexedDB, and nothing here can reach them.
// The next two lines are written by tools/stamp.mjs. Don't edit them by hand.
const VERSION = 'ba06aa788d98';
const FILES = ["css/app.css","fonts/caveat-brush.woff2","fonts/dm-sans-ext.woff2","fonts/dm-sans.woff2","fonts/sora-ext.woff2","fonts/sora.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","./","js/audio.js","js/config.js","js/db.js","js/guide.js","js/main.js","js/mp3-worker.js","js/share.js","js/sparkle.js","js/store.js","manifest.webmanifest","vendor/lame.js"];

const PREFIX = 'greenroom-studio-app-', CACHE = PREFIX + VERSION;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
// Other apps can share this web address, so only clear out our own old copies.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// A new version waits until the app is closed, or the singer taps the notice.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const home = new URL('./', self.registration.scope).href, bare = u.origin + u.pathname;
  const key = bare === home + 'index.html' ? home : bare;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || fetch(e.request)));
});
