// 서비스워커: 오프라인 화면, 알림 받기, 알림 버튼 처리. 다른 모듈을 불러오지 않는다.
const sw = self as unknown as ServiceWorkerGlobalScope;
declare const __FILES__: string[];
interface Msg {
  title: string;
  body: string;
  acts?: { a: string; t: string }[];
  id?: string;
  type?: string;
  go?: string;
  tag?: string;
}
const SHELL = 'haru-__VER__';
const KEEP = 'haru-fonts';
const FILES = __FILES__;

sw.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => sw.skipWaiting()));
});
sw.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== KEEP).map((k) => caches.delete(k)))).then(() => sw.clients.claim()),
  );
});
sw.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|cal)\//.test(u.pathname)) return;
  if (e.request.mode === 'navigate') {
    // 새 판이 있으면 새 판을, 연결이 없거나 느리면 담아둔 판을
    e.respondWith(
      Promise.race([fetch(e.request), new Promise<Response>((_, no) => setTimeout(() => no(new Error('slow')), 2500))])
        .then((r) => {
          if (r.ok) {
            const c = r.clone();
            void caches.open(SHELL).then((x) => x.put('/', c));
          }
          return r;
        })
        .catch(async () => (await caches.match('/')) ?? Response.error()),
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ??
        fetch(e.request).then((r) => {
          if (r.ok && u.pathname.endsWith('.woff2')) {
            const c = r.clone();
            void caches.open(KEEP).then((x) => x.put(e.request, c));
          }
          return r;
        }),
    ),
  );
});

const show = (m: Msg) =>
  sw.registration.showNotification(m.title, {
    body: m.body, tag: m.tag, lang: 'ko', icon: '/icon-192.png', badge: '/badge.png', data: m, renotify: !!m.tag,
    actions: (m.acts ?? []).slice(0, 2).map((x) => ({ action: x.a, title: x.t })),
  } as NotificationOptions);
sw.addEventListener('push', (e) => {
  let m: Msg;
  try {
    m = e.data!.json() as Msg;
  } catch {
    m = { title: '하루', body: '잠깐 들여다볼까요?' };
  }
  e.waitUntil(show(m));
});

const token = (): Promise<string | undefined> =>
  new Promise((ok) => {
    const q = indexedDB.open('haru');
    q.onerror = () => ok(undefined);
    q.onsuccess = () => {
      try {
        const g = q.result.transaction('kv').objectStore('kv').get('token');
        g.onsuccess = () => (ok(g.result as string), q.result.close());
        g.onerror = () => ok(undefined);
      } catch {
        ok(undefined);
      }
    };
  });
async function answer(a: string, m: Msg): Promise<void> {
  const wins = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const openApp = async (hash: string) => {
    const w = wins[0];
    if (!w) return void (await sw.clients.openWindow('/' + hash));
    w.postMessage({ go: hash });
    await w.focus();
  };
  if (!a || a === 'open') return openApp(m.go ?? '#now');
  if (a === 'ok') return;
  const t = await token();
  const done = t
    ? await fetch('/api/me/act', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify({ a, id: m.id }) }).then(async (r) => r.ok && ((await r.json()) as { n: number }).n > 0, () => false)
    : false;
  if (done) {
    for (const w of wins) w.postMessage({ sync: 1 });
    if (a === 'start') await show({ title: '시작했어요', body: '해가 넘어가면 알려줄게요. 지금은 첫 동작만요.', tag: 'start', go: '#focus', acts: [{ a: 'open', t: '같이 있기' }] });
    return;
  }
  // 서버가 없거나 끊겼으면 앱이 직접 처리한다
  if (wins[0]) return wins[0].postMessage({ do: a, id: m.id });
  await sw.clients.openWindow(`/#do=${encodeURIComponent(a)}~${encodeURIComponent(m.id ?? '')}`);
}
sw.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(answer(e.action, e.notification.data as Msg));
});
sw.addEventListener('pushsubscriptionchange', (e) => {
  // 브라우저가 구독을 갈아 끼우면 새 주소를 알려준다
  const ev = e as unknown as ExtendableEvent & { oldSubscription?: PushSubscription };
  ev.waitUntil(
    (async () => {
      const t = await token();
      const h = (await (await fetch('/api/hello')).json()) as { vapid: string };
      const s = await sw.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: h.vapid });
      if (t) await fetch('/api/me/sub', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(s.toJSON()) });
    })(),
  );
});
