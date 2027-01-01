import { useSyncExternalStore } from 'react';
import type { Entity, LT, State } from '../shared/types.ts';
import * as A from '../shared/act.ts';
import { dayOf, diff, addDays, lifeDay, nowIn } from '../shared/time.ts';
import { housekeeping } from '../shared/remote.ts';
import type { Sent } from '../shared/nudge.ts';
import type { Session } from './view.ts';
import { open, putEnts, putKv, wipe } from './persist.ts';

export const TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
  } catch {
    return 'Asia/Seoul';
  }
})();

export interface Toast {
  n: number;
  text: string;
  undo?: () => void;
}
export interface Snap {
  ready: boolean;
  s: State;
  now: LT;
  sent: Sent[];
  /** 서버: none 없음(기기 전용), on 연결됨, off 잠시 끊김, lost 열쇠가 더는 안 맞음 */
  link: 'none' | 'on' | 'off' | 'lost';
  ai: boolean;
  vapid?: string;
  invite?: boolean;
  feed?: string;
  push: 'unknown' | 'no' | 'ask' | 'on' | 'denied' | 'install';
  /** 이번에 열려 있는 동안만 기억하는 것 */
  x: Session;
  toast?: Toast;
  /** 체험판: 꾸며낸 한 달을 보는 중 */
  sample?: boolean;
  /** 체험판: 내 Claude 계정의 저장 공간에 이어져 있음 */
  cloud?: boolean;
}
let snap: Snap = { ready: false, s: A.emptyState(TZ), now: nowIn(TZ), sent: [], link: 'none', ai: false, push: 'unknown', x: { away: 0, skip: [] } };
const subs = new Set<() => void>();
export const get = (): Snap => snap;
export function set(p: Partial<Snap>): void {
  snap = { ...snap, ...p };
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useSnap = (): Snap => useSyncExternalStore(subscribe, get);

export const setX = (p: Partial<Session>): void => set({ x: { ...snap.x, ...p } });

// ── 바꾸기 ───────────────────────────────────────────────
let toastN = 0;
export const toast = (text: string, undo?: () => void): void => set({ toast: { n: ++toastN, text, undo } });
export function act(es: Entity | Entity[], msg?: string): void {
  const list = Array.isArray(es) ? es : [es];
  if (!list.length) return;
  const before = snap.s;
  const s = A.apply(before, list);
  set({ s });
  save(s, list);
  if (msg)
    toast(msg, () => {
      setX({ done: undefined });
      act(A.undo(before, list));
    });
}
/** 다른 곳에서 온 것을 합친다 */
export function take(es: Entity[]): void {
  const s = A.apply(snap.s, es);
  const m = byId(s);
  putEnts(es.flatMap((e) => m.get(e.id) ?? []));
  set({ s });
  if (!snap.ready) return;
  daily();
  visit();
}
const byId = (s: State) => new Map(A.entities(s).map((e) => [e.id, e]));
function save(s: State, list: Entity[]) {
  const m = byId(s);
  putEnts(list.flatMap((e) => m.get(e.id) ?? []));
  soon();
}
/** 체험판에서 아침과 밤을 오가 볼 때만 쓰는 시각 차이(분) */
let warp = 0;
export const now = (): LT => nowIn(snap.s.me.tz, Date.now() + warp * 60000);
export function travel(min: number): void {
  warp = min;
  set({ now: now() });
  daily();
}
/** 지금 시각으로 동작을 만들어 실행 */
export const go = (f: (s: State, now: LT) => Entity | Entity[], msg?: string): void => act(f(snap.s, now()), msg);

// ── 서버 ─────────────────────────────────────────────────
let token = '';
let rev = 0;
let synced: Record<string, number> = {};
export class ApiError extends Error {
  status: number;
  constructor(m: string, status: number) {
    super(m);
    this.status = status;
  }
}
export async function api<T>(path: string, body?: object, method = 'POST', ms = 20_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) });
  } catch {
    if (snap.link === 'on') set({ link: 'off' });
    throw new ApiError('지금은 연결이 안 돼요. 적어둔 건 기기에 그대로 있어요.', 0);
  }
  const j = (await r.json().catch(() => ({}))) as { error?: string; auth?: boolean };
  if (!r.ok) {
    if (j.auth) set({ link: 'lost' });
    throw new ApiError(j.error ?? '잠시 뒤 다시 해주세요.', r.status);
  }
  return j as T;
}
export async function hello(): Promise<void> {
  if (__DEMO__) return;
  try {
    const h = await api<{ haru?: number; ai: boolean; vapid: string; invite: boolean }>('/api/hello', undefined, 'GET', 5000);
    if (h.haru) putKv('hello', { ai: h.ai, vapid: h.vapid, invite: h.invite });
    if (h.haru) set({ ai: h.ai, vapid: h.vapid, invite: h.invite, link: token ? (snap.link === 'lost' ? 'lost' : 'on') : 'none' });
  } catch {
    set({ link: token ? 'off' : 'none' });
  }
}
export const hasServer = (): boolean => !!snap.vapid;
function keep(t: string, feed: string) {
  token = t;
  rev = 0;
  synced = {};
  putKv('token', t);
  putKv('feed', feed);
  putKv('rev', 0);
  putKv('synced', {});
  set({ link: 'on', feed });
}
export async function join(invite?: string): Promise<void> {
  const r = await api<{ token: string; feed: string }>('/api/join', { tz: snap.s.me.tz, invite });
  keep(r.token, r.feed);
  await sync();
}
export async function pairWith(code: string): Promise<void> {
  const r = await api<{ token: string; feed: string }>('/api/pair/use', { code });
  keep(r.token, r.feed);
  await sync();
}
let busy: Promise<void> | null = null;
let timer = 0;
const soon = () => {
  if (!token) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void sync(), 700);
};
export function sync(): Promise<void> {
  if (!token || snap.link === 'lost') return Promise.resolve();
  return (busy ??= (async () => {
    try {
      for (let i = 0; i < 3; i++) {
        const out = A.entities(snap.s).filter((e) => e.u > (synced[e.id] ?? 1)).slice(0, 1500);
        const r = await api<{ rev: number; pull: Entity[]; reset?: boolean }>('/api/me/sync', { rev, push: out });
        if (r.reset) {
          synced = {};
          rev = 0;
          continue;
        }
        for (const e of out) synced[e.id] = e.u;
        if (r.pull.length) {
          const s = A.apply(snap.s, r.pull);
          const m = byId(s);
          const got = r.pull.flatMap((e) => m.get(e.id) ?? []);
          for (const e of r.pull) if (m.get(e.id)!.u <= e.u) synced[e.id] = Math.max(synced[e.id] ?? 0, e.u);
          putEnts(got);
          set({ s });
        }
        rev = r.rev;
        putKv('rev', rev);
        putKv('synced', synced);
        if (snap.link !== 'on') set({ link: 'on' });
        if (!A.entities(snap.s).some((e) => e.u > (synced[e.id] ?? 1))) break;
      }
    } catch {
      /* 연결되면 다시 한다 */
    } finally {
      busy = null;
    }
  })());
}
export async function forget(): Promise<void> {
  if (token) await api('/api/me/all', undefined, 'DELETE');
  const at = snap.sample ? 0 : await burn?.();
  if (__DEMO__) return fresh(at);
  await wipe();
  location.hash = '';
  location.reload();
}
/** 체험판에서 저장 공간을 비우는 방법. 비운 시각을 돌려준다 */
let burn: (() => Promise<number>) | undefined;
export const useBurn = (f: typeof burn): void => void (burn = f);
/** 체험판을 처음으로 되돌린다 */
export async function fresh(since?: number): Promise<void> {
  // 화면부터 비운다: 지우는 동안 옛 기록이 다시 저장되지 않게
  day = '';
  warp = 0;
  location.hash = '';
  set({ s: A.emptyState(TZ), sent: [], x: { away: 0, skip: [] }, now: nowIn(TZ), sample: undefined, toast: undefined });
  await wipe();
  if (since) putKv('since', since);
}

// ── 시작 ─────────────────────────────────────────────────
let day = '';
export function markSent(x: Sent): void {
  const from = addDays(dayOf(x.at), -21);
  const sent = [...snap.sent.filter((y) => y.at >= from), x];
  set({ sent });
  putKv('sent', sent);
}
function daily() {
  const n = now();
  const d = lifeDay(n, snap.s.me);
  if (d === day || !snap.s.me.onboarded) return;
  // 자고 나면 어제 넘긴 것도, 방금 끝낸 것도 새로 시작한다
  if (day) setX({ skip: [], done: undefined, restUntil: undefined });
  day = d;
  act(housekeeping(snap.s, n));
}
/** 들렀다는 표시. 대답이 없던 건지 그냥 안 본 건지 구분한다 */
function visit() {
  if (!snap.s.me.onboarded || document.visibilityState !== 'visible') return;
  const n = now();
  const l = snap.s.days[lifeDay(n, snap.s.me)];
  if (!l?.seen || diff(l.seen, n) >= 10) act(A.seen(snap.s, n));
}
export async function boot(more?: (kv: Map<string, unknown>) => Promise<unknown>): Promise<void> {
  const { ents, kv } = await open();
  token = (kv.get('token') as string) ?? '';
  rev = (kv.get('rev') as number) ?? 0;
  synced = (kv.get('synced') as Record<string, number>) ?? {};
  let s = A.apply(A.emptyState(TZ), ents);
  // 마지막으로 만난 서버를 기억해서, 끊겨 있어도 '서버 없음'으로 보이지 않게 한다
  set({ ...(kv.get('hello') as object), s, sent: (kv.get('sent') as Sent[]) ?? [], feed: kv.get('feed') as string, link: token ? 'off' : 'none', now: nowIn(s.me.tz), sample: !!kv.get('sample') });
  const first = Promise.all([hello().then(sync), more?.(kv)]);
  await Promise.race([first, new Promise((ok) => setTimeout(ok, more && !s.me.onboarded ? 2500 : token ? 1500 : 300))]);
  s = snap.s;
  if (s.me.tz !== TZ && s.me.onboarded) act(A.setMe(s, { tz: TZ }));
  set({ ready: true, x: { ...snap.x, away: s.me.onboarded ? A.daysAway(snap.s, now()) : 0 } });
  daily();
  visit();
  const beat = () => {
    const n = now();
    if (n !== snap.now) set({ now: n });
    daily();
  };
  setInterval(beat, 5000);
  setInterval(() => document.visibilityState === 'visible' && void (snap.link === 'off' ? hello().then(sync) : sync()), 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      beat();
      void sync().then(visit);
    }
  });
  window.addEventListener('online', () => void hello().then(sync));
}
