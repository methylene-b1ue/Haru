import { perform } from '../shared/remote.ts';
import { tick, type Nudge } from '../shared/nudge.ts';
import { openSheet } from './ui.tsx';
import { act, api, get, hasServer, join, markSent, now, set, subscribe, sync } from './store.ts';

/** 알림 연결. 서버가 있으면 앱이 닫혀 있어도, 없으면 열려 있는 동안만 챙긴다. */
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = (): boolean => matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;
export const isIos = ios;
let reg: ServiceWorkerRegistration | undefined;

let banner: ((n: Nudge) => void) | null = null;
export const onBanner = (f: (n: Nudge) => void): void => void (banner = f);

const canPush = () => !!reg && 'PushManager' in window && 'Notification' in window;
async function check(): Promise<void> {
  if (__DEMO__ || !('serviceWorker' in navigator)) return set({ push: 'no' });
  if (ios && !standalone()) return set({ push: 'install' });
  if (!canPush()) return set({ push: 'no' });
  if (Notification.permission === 'denied') return set({ push: 'denied' });
  const s = await reg!.pushManager.getSubscription().catch(() => null);
  set({ push: s && Notification.permission === 'granted' && hasServer() ? 'on' : 'ask' });
  if (s && get().link === 'on') void api('/api/me/sub', s.toJSON()).catch(() => {});
}
export async function setupPush(): Promise<void> {
  if (!__DEMO__ && 'serviceWorker' in navigator && import.meta.env.PROD) {
    reg = await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ go?: string; sync?: 1; do?: string; id?: string }>) => {
      if (e.data.go) location.hash = e.data.go;
      if (e.data.sync) void sync();
      if (e.data.do) reply(e.data.do, e.data.id);
    });
  }
  const m = /^#do=([^~]*)~(.*)$/.exec(location.hash);
  if (m) {
    location.replace('#now');
    if (m[1] === 'capture') openSheet({ k: 'capture' });
    else reply(decodeURIComponent(m[1]), decodeURIComponent(m[2]) || undefined);
  }
  // 다른 앱에서 '공유'로 보낸 것
  const q = new URLSearchParams(location.search);
  const text = ['title', 'text', 'url'].map((k) => q.get(k)).filter(Boolean).join('\n');
  if (text && get().s.me.onboarded) {
    history.replaceState(null, '', location.pathname + location.hash);
    openSheet({ k: 'capture', text });
  }
  await check();
  let was = get().link;
  subscribe(() => {
    if (get().link !== was) {
      was = get().link;
      void check();
    }
  });
  setInterval(local, 15_000);
  setTimeout(local, 2500);
}
export function reply(a: string, id?: string): void {
  if (a === 'ok') return;
  if (a === 'open') return;
  act(perform(get().s, a, id, now()));
}
/** 알림 켜기. 사용자가 누른 순간에만 부른다 */
export async function enablePush(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  const p = await Notification.requestPermission();
  if (p !== 'granted') {
    await check();
    return false;
  }
  if (reg && hasServer()) {
    if (get().link === 'none') await join();
    await navigator.serviceWorker.ready;
    const s = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: get().vapid }));
    await api('/api/me/sub', s.toJSON());
  }
  await check();
  return true;
}
export async function disablePush(): Promise<void> {
  const s = await reg?.pushManager.getSubscription();
  if (s) {
    await api('/api/me/sub', { endpoint: s.endpoint }, 'DELETE').catch(() => {});
    await s.unsubscribe();
  }
  await check();
}
export const testPush = (): Promise<{ n: number }> => api('/api/me/sub/test', {});

/** 서버 알림이 없을 때: 앱이 열려 있는 동안 같은 엔진으로 직접 챙긴다 */
function local(): void {
  const { s, sent, push } = get();
  if (push === 'on') return;
  const t = now();
  for (const n of tick(s, sent, t)) {
    markSent({ key: n.key, at: t, type: n.type, id: n.id, level: n.level });
    if (document.visibilityState === 'visible') {
      // 지금 화면이 이미 묻고 있는 것은 겹쳐 묻지 않는다
      if (!['brief', 'start', 'wind', 'bed', 'away', 'find', 'park'].includes(n.type) && !(n.type === 'focus' && n.acts[0]?.a === 'done')) banner?.(n);
    }
    else if (reg && 'Notification' in window && Notification.permission === 'granted')
      void reg.showNotification(n.title, { body: n.body, tag: n.key, lang: 'ko', icon: '/icon-192.png', data: n, actions: n.acts.map((x) => ({ action: x.a, title: x.t })) } as NotificationOptions);
  }
}
