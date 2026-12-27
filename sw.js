// 오프라인 캐시: 앱 화면과 성경 데이터를 기기에 저장 (온라인 저장 API는 캐시하지 않음)
const CACHE = 'malsseum-seojae-v1.7.0';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'data/bible.json', 'data/versions.json', 'data/paragraphs.json', 'manifest.webmanifest', 'icons/icon.svg', 'notes/', 'notes/index.html', 'notes/notes.js', 'notes/notes.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/')) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok && u.origin === location.origin) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
