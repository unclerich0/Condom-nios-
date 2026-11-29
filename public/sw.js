// Service worker: shell offline + Web Push + clique na notificação
const CACHE = 'portaria-v8';
const SHELL = ['/', '/morador', '/seguranca', '/admin', '/css/app.css?v=8', '/js/ui.js?v=8', '/js/api.js?v=8', '/js/shell.js?v=8', '/js/history.js?v=8', '/js/photo.js?v=8', '/js/login.js?v=8', '/js/morador.js?v=8', '/js/seguranca.js?v=8', '/js/admin.js?v=8', '/icons/icon.svg', '/icons/icon-192.png', '/manifest.webmanifest'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Nunca intercetar nem cachear API / autenticação / sessão.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/api')) return;
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isAsset = /\.(js|css)$/.test(url.pathname) || url.pathname.endsWith('/sw.js');
  // js/css: network-first e a ignorar a cache HTTP (max-age da CDN/Safari).
  const req = isAsset ? new Request(e.request, { cache: 'reload' }) : e.request;
  e.respondWith(fetch(req).then((res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match(e.request, { ignoreSearch: true }) || caches.match('/'))));
});

self.addEventListener('push', (e) => {
  let data = {}; try { data = e.data.json(); } catch { data = { title: 'Portaria', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || 'Portaria', { body: data.body || '', tag: data.tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: data.url || '/' } }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow(target);
  }));
});
