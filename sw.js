const CACHE = 'eldy-shell-v7';
const SHELL = ['./', './index.html', './style.css', './manifest.webmanifest', './icon.svg', './js/app.js', './js/engine.js', './js/state.js', './js/speech.js', './js/emergency.js', './js/onboarding.js', './js/demo.js', './js/mail.js', './js/safety.js', './js/config.js', './js/sync.js', './js/merge.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html')))
  );
});
