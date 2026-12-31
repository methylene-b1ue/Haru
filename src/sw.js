// 하루 서비스 워커. 파일 목록과 판 번호는 빌드할 때 채워진다(vite.config.ts).
const VER = 'haru-__VER__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VER).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('haru-') && k !== VER).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
// 인터넷이 없어도, 느려도 바로 열린다. 새 판은 뒤에서 받아 두었다가 다음에 열 때 쓴다.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return
  const key = e.request.mode === 'navigate' ? './' : e.request
  e.respondWith(caches.match(key, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)))
})

// 서버는 '지금'이라는 신호만 보낸다. 무슨 일인지는 기기 안에서 읽는다.
const read = (k) => new Promise((ok) => {
  const r = indexedDB.open('haru', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onerror = () => ok(null)
  r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => ok(g.result); g.onerror = () => ok(null) } catch { ok(null) } }
})
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    const now = Date.now()
    const due = ((await read('bells')) || []).filter((b) => b.t <= now + 90e3 && b.t > now - 30 * 60e3)
    const last = due.length ? due[due.length - 1].t : 0
    const show = due.filter((b) => b.t === last)
    if (!show.length) show.push({ id: 'haru', title: '하루', body: '묶어 둔 때가 됐어요' })
    await Promise.all(show.map((b) => self.registration.showNotification(b.title, { body: b.body, tag: b.id, icon: './icon-192.png', badge: './badge.png', lang: 'ko' })))
  })())
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('./'))))
})
