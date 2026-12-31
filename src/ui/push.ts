import { idbSet } from '../engine/persist'
import { get } from '../engine/store'
import { occurrence } from '../engine/suggest'
import { MIN } from '../engine/time'

/**
 * 알림. 서버가 있으면 웹 푸시로, 없으면 앱이 열려 있는 동안만.
 * 서버에는 '언제 깨울지'만 보낸다. 무슨 일인지는 서비스 워커가 기기 안 저장소에서 읽는다.
 */
let server: { key: string } | null = null
export async function probe() {
  if (__SINGLE__ || self !== top || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return
  try {
    const r = await fetch('./api/push/key', { cache: 'no-store' })
    if (r.ok && /json/.test(r.headers.get('content-type') ?? '')) server = await r.json()
  } catch { /* 서버 없이 쓰는 경우 */ }
}
export const pushState = (): 'none' | 'local' | 'server' => (typeof Notification === 'undefined' || self !== top ? 'none' : server ? 'server' : 'local')

export async function togglePush(on: boolean): Promise<boolean> {
  if (!on) {
    try { const sub = await (await navigator.serviceWorker.ready).pushManager?.getSubscription(); if (sub) { await fetch('./api/push/off', post({ endpoint: sub.endpoint })); await sub.unsubscribe() } } catch { /* 이미 꺼진 상태 */ }
    return false
  }
  try {
    if ((await Notification.requestPermission()) !== 'granted') return false
    if (server) await sync(true)
    return true
  } catch { return false }
}
const post = (b: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })

export interface Bell { t: number; id: string; title: string; body: string }
const DAYS = 14
/** 앞으로 울릴 때를 모은다. 앱을 열 때마다 새로 맞추고, 두 주 동안 들르지 않으면 조용해진다. */
export function bells(now: number): Bell[] {
  const s = get(), out = new Map<string, Bell>()
  for (const k of s.knots) for (let d = 0; d < (k.daily ? DAYS : 1); d++) {
    const o = occurrence(k, now + d * 86400000, s.set.dayStart)
    if (!o) continue
    const add = (t: number, body: string) => { t = Math.round(t / MIN) * MIN; if (t > now && t < now + DAYS * 86400000) out.set(k.id + t, { t, id: k.id, title: k.title, body }) }
    if (k.kind === 'appt') { add(o.ready, '이제 준비를 시작하면 돼요'); add(o.leave, '문을 나설 때예요') }
    else add(o.at, '지금이에요')
  }
  return [...out.values()].sort((a, b) => a.t - b.t).slice(0, 90)
}
const u8 = (b: string) => Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export async function sync(force = false) {
  if (!server || (!force && !get().set.push)) return
  const list = bells(Date.now())
  await idbSet('bells', list) // 무슨 일인지는 여기, 기기 안에만
  const reg = await navigator.serviceWorker.ready
  const opt = { userVisibleOnly: true, applicationServerKey: u8(server.key) }
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe(opt).catch(async (e) => { const old = await reg.pushManager.getSubscription(); if (!old) throw e; await old.unsubscribe(); return reg.pushManager.subscribe(opt) })
  await fetch('./api/push/on', post({ sub: sub.toJSON(), times: [...new Set(list.map((b) => b.t))] }))
}

let last = Date.now()
/** 앱이 열려 있는 동안의 알림 */
export function localTick() {
  const s = get(), now = Date.now()
  if (s.set.push && !server && typeof Notification !== 'undefined' && Notification.permission === 'granted')
    for (const k of s.knots) {
      const o = occurrence(k, last, s.set.dayStart)
      if (!o) continue
      const hit = k.kind === 'appt' ? (o.ready > last && o.ready <= now ? `이제 준비를 시작하면 돼요` : o.leave > last && o.leave <= now ? '문을 나설 때예요' : '') : o.at > last && o.at <= now ? '지금이에요' : ''
      if (hit) try { new Notification(k.title, { body: hit, icon: './icon-192.png', tag: k.id }) } catch { /* 일부 안드로이드는 서비스 워커로만 된다 */ void navigator.serviceWorker?.ready.then((r) => r.showNotification(k.title, { body: hit, icon: './icon-192.png', tag: k.id })) }
    }
  last = now
}
