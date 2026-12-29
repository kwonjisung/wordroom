// 오프라인 캐시: 앱 화면과 성경 데이터를 기기에 저장 (온라인 저장 API는 캐시하지 않음)
const CACHE = 'malsseum-seojae-v1.7.4';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/coffee.js', 'data/bible.json', 'data/versions.json', 'data/paragraphs.json', 'manifest.webmanifest', 'icons/icon.svg', 'notes/', 'notes/index.html', 'notes/notes.js', 'notes/notes.css'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/')) return;
  const big = /\/data\/(bible|paragraphs)\.json$/.test(u.pathname);
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok && u.origin === location.origin) c.put(e.request, r.clone()); return r; });
    if (big && hit) { net.catch(() => {}); return hit; }          // 성경 본문: 기기 저장본 먼저 (크고 잘 안 바뀜)
    return net.catch(() => hit || Response.error());              // 앱 화면·코드: 항상 최신 먼저, 오프라인이면 저장본
  }));
});
