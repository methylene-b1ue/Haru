import type { DayLog, Entity, Ev, EvType, LT, Memo, Parked, Profile, Live, Size, State, Task, Watch, Finding, Sky, Day } from './types.ts';
import { add, addDays, at, dayOf, lifeDay, minOfDay } from './time.ts';
import { toSteps, uid } from './breakdown.ts';

/**
 * 상태를 바꾸는 모든 동작. 화면, 알림 버튼(서비스워커→서버), 서버의 밤 정리가 같은 함수를 쓴다.
 * 각 함수는 바뀐 엔티티만 돌려준다.
 */
let last = 0;
const stamp = () => (last = Math.max(last + 1, Date.now()));
const up = <T extends Entity>(e: T, p: Partial<T>): T => ({ ...e, ...p, u: stamp() });

export const newProfile = (tz: string): Profile => ({
  k: 'me', id: 'me', u: 1, name: '', tz, wake: 480, sleep: 1440, roles: [], hard: [], words: [], meds: [],
  care: { water: false, meal: false, wash: false, move: false }, budget: 6, nudges: true, tone: 'warm', civicSeen: [], sound: true, theme: 'auto',
});
export const emptyState = (tz: string): State => ({ me: newProfile(tz), live: { k: 'live', id: 'live', u: 1 }, tasks: [], days: {}, watches: [], finds: [], parks: [], memos: [] });

export function dayLog(s: State, date: Day): DayLog {
  return s.days[date] ?? { k: 'day', id: 'd' + date, u: 0, date, ev: [] };
}
export function logEv(s: State, now: LT, ev: Omit<Ev, 't'>): DayLog {
  const d = dayLog(s, lifeDay(now, s.me));
  return up(d, { ev: [...d.ev, { i: uid(), t: now, ...ev }] });
}
const evOf = (t: Task, type: EvType, x: Partial<Ev> = {}): Omit<Ev, 't'> => ({ type, id: t.id, title: t.title, cat: t.cat, ...x });

export const start = (s: State, t: Task, size: Size, planMin: number, now: LT): Entity[] => [
  up(s.live, { focus: { id: t.id, title: t.title, start: now, ms: Date.now(), plan: planMin, size } }),
  logEv(s, now, evOf(t, 'start', { size })),
];

/** 끝. 작은 크기로 끝냈다면 일이 다 끝난 것인지에 따라 part로 남긴다 */
export function finish(s: State, t: Task, now: LT, o: { min?: number; est?: number; size?: Size; whole?: boolean } = {}): Entity[] {
  const date = lifeDay(now, s.me);
  const whole = o.whole ?? true;
  const out: Entity[] = [logEv(s, now, evOf(t, whole ? 'done' : 'part', { min: o.min, est: o.est, size: o.size }))];
  if (s.live.focus?.id === t.id) out.push(up(s.live, { focus: null }));
  if (t.rep) out.push(up(t, { lastDone: date, moved: 0, notBefore: undefined, mark: undefined, steps: t.steps.map((x) => ({ ...x, done: undefined })) }));
  else if (whole) out.push(up(t, { status: 'done', doneAt: now, mark: undefined }));
  else out.push(up(t, { moved: 0, notBefore: add(now, 90) }));
  return out;
}

export const stepDone = (t: Task, id: string, now: LT, on = true): Task => up(t, { steps: t.steps.map((x) => (x.id === id ? { ...x, done: on ? now : undefined } : x)) });

export const pause = (s: State, t: Task, text: string, now: LT): Entity[] => [
  up(t, { mark: text ? { t: text, at: now } : t.mark }),
  up(s.live, { focus: null }),
];
export const dropFocus = (s: State): Live => up(s.live, { focus: null });

/** 오늘은 말고 */
export function later(s: State, t: Task, now: LT, to: 'hour' | 'evening' | 'tomorrow' | 'week'): Entity[] {
  const date = lifeDay(now, s.me);
  const nb =
    to === 'hour' ? add(now, 60)
    : to === 'evening' ? (minOfDay(now) < 1080 ? at(date, 1080) : add(now, 90))
    : to === 'tomorrow' ? at(addDays(date, 1), s.me.wake)
    : at(addDays(date, 7), s.me.wake);
  const far = to === 'tomorrow' || to === 'week';
  if (t.rep && far) return [up(t, { lastDone: date })];
  const p: Partial<Task> = { notBefore: nb, slot: t.rep ? t.slot : undefined };
  if (far) p.moved = t.moved + 1;
  // 진짜 마감이 아니면 날짜도 함께 옮겨서 '밀린 일'이 생기지 않게 한다
  if (t.due && !t.hard && t.due < nb) p.due = at(dayOf(nb), 1439);
  return [up(t, p)];
}

export const letGo = (s: State, t: Task, now: LT): Entity[] => [up(t, { status: 'gone', doneAt: now }), logEv(s, now, evOf(t, 'gone'))];
export const reopen = (t: Task): Task => up(t, { status: 'open', doneAt: undefined });
export const edit = (t: Task, p: Partial<Task>): Task => up(t, p);

export const setSky = (s: State, sky: Sky, now: LT): DayLog => up(dayLog(s, lifeDay(now, s.me)), { sky, skyAt: now });
export const care = (s: State, now: LT, title: string, id?: string): DayLog => logEv(s, now, { type: 'care', title, cat: 'body', id });
export const rest = (s: State, now: LT, min?: number): DayLog => logEv(s, now, { type: 'rest', title: '쉬기', min });
export const stuck = (s: State, t: Task, now: LT, why: string): DayLog => logEv(s, now, evOf(t, 'stuck', { why }));
export const setMe = (s: State, p: Partial<Profile>): Profile => up(s.me, p);
export const seen = (s: State, now: LT): DayLog => up(dayLog(s, lifeDay(now, s.me)), { seen: now });

export const newMemo = (text: string, now: LT): Memo => ({ k: 'memo', id: uid('m'), u: stamp(), text, at: now });
export const newPark = (text: string, now: LT): Parked => ({ k: 'park', id: uid('p'), u: stamp(), text, until: add(now, 1440), state: 'wait' });
export const newWatch = (url: string, name: string, type: Watch['type'], words: string[]): Watch => ({ k: 'watch', id: uid('w'), u: stamp(), url, name, type, words, seen: [] });
export const remove = <T extends Entity>(e: T): T => up(e, { del: 1 } as Partial<T>);
export const touch = up;

/** 찾은 일정을 승인하면 쪼개진 할 일이 된다 */
export function accept(f: Finding, now: LT): Entity[] {
  const steps = f.steps.length ? f.steps : [{ t: '안내 페이지 열어보기', min: 2 }, { t: '신청하거나 확인하기', min: 10 }];
  const t: Task = {
    id: uid('t'), k: 'task', u: stamp(), title: f.title, cat: f.cat, energy: 2, min: steps.reduce((a, x) => a + x.min, 0),
    tiny: { t: f.url ? '안내 페이지 열어만 보기' : steps[0].t, min: 1 }, steps: toSteps(steps), due: f.due, hard: f.hard, moved: 0, status: 'open', born: now,
    docs: f.docs.length ? f.docs : undefined, note: f.why,
    src: { type: f.key ? 'civic' : 'watch', url: f.url, name: f.from, quote: f.quote },
  };
  // 아직 열리지 않은 신청은 열리는 날부터 꺼낸다
  if (f.start && f.start > now) t.notBefore = f.start;
  return [t, up(f, { state: 'kept' })];
}

/**
 * 밤 정리. 못 한 일을 사용자가 옮기게 두지 않는다.
 * 지나간 '그날 하기로 한 일'은 조용히 다음날로, 지난 약속은 닫는다.
 */
export function sweep(s: State, now: LT): Entity[] {
  const date = lifeDay(now, s.me);
  const out: Entity[] = [];
  for (const t of s.tasks) {
    if (t.del || t.status !== 'open') continue;
    if (t.at && lifeDay(t.at, s.me) < date) out.push(up(t, { status: 'done', doneAt: t.at }));
    else if (t.due && !t.hard && !t.rep && lifeDay(t.due.slice(11) === '23:59' ? dayOf(t.due) + 'T12:00' : t.due, s.me) < date)
      out.push(up(t, { due: at(date, 1439), moved: t.moved + 1, slot: undefined, notBefore: undefined }));
    else if (t.slot && t.slot.d && t.slot.d < date) out.push(up(t, { slot: undefined, moved: t.moved + 1 }));
  }
  if (s.live.focus && lifeDay(s.live.focus.start, s.me) < date) out.push(up(s.live, { focus: null }));
  return out;
}

/** 오래 비웠다가 돌아왔을 때: 진짜 마감만 남기고 나머지는 내려놓는다. 비운 사이 지난 마감도 아직 손쓸 수 있으니 숨기지 않는다 */
export function comeback(s: State, now: LT): { keep: Task[]; shelve: Task[] } {
  const open = s.tasks.filter((t) => !t.del && t.status === 'open' && !t.rep && !t.at);
  const keep = open.filter((t) => t.hard && t.due && t.due >= add(now, -21 * 1440)).sort((a, b) => a.due!.localeCompare(b.due!));
  return { keep, shelve: open.filter((t) => !keep.includes(t)) };
}
export const shelve = (ts: Task[], s: State, now: LT): Entity[] =>
  ts.map((t, i) => up(t, { notBefore: at(addDays(lifeDay(now, s.me), 1 + Math.floor(i / 2)), s.me.wake), due: t.hard ? t.due : undefined, moved: 0, slot: undefined }));

export function daysAway(s: State, now: LT): number {
  const date = lifeDay(now, s.me);
  const ds = Object.values(s.days).filter((d) => d.date < date && (d.seen || d.ev.length)).map((d) => d.date).sort();
  const l = ds.at(-1);
  return l ? Math.round((Date.parse(date) - Date.parse(l)) / 864e5) : 0;
}

// ── 합치기 ───────────────────────────────────────────────
/** 늦게 쓴 쪽이 이긴다. 하루 기록만은 두 기기의 사건을 합친다 */
export function merge(a: Entity | undefined, b: Entity): Entity {
  if (!a) return b;
  if (a.k === 'day' && b.k === 'day') {
    const [o, n] = a.u <= b.u ? [a, b] : [b, a];
    const key = (e: Ev) => e.i ?? `${e.t}|${e.type}|${e.id ?? e.title ?? ''}`;
    const cut = [...new Set([...(o.cut ?? []), ...(n.cut ?? [])])];
    const m = new Map<string, Ev>();
    for (const e of [...o.ev, ...n.ev]) m.set(key(e), e);
    for (const c of cut) m.delete(c);
    return { ...o, ...n, ev: [...m.values()].sort((x, y) => x.t.localeCompare(y.t)), ...(cut.length ? { cut } : {}) };
  }
  return b.u >= a.u ? b : a;
}

export function apply(s: State, es: Entity[]): State {
  if (!es.length) return s;
  const n: State = { ...s };
  const list = <T extends Entity>(xs: T[], e: T): T[] => {
    const i = xs.findIndex((x) => x.id === e.id);
    if (i < 0) return [...xs, e];
    const c = xs.slice();
    c[i] = merge(xs[i], e) as T;
    return c;
  };
  for (const e of es) {
    if (e.k === 'task') n.tasks = list(n.tasks, e);
    else if (e.k === 'watch') n.watches = list(n.watches, e);
    else if (e.k === 'find') n.finds = list(n.finds, e);
    else if (e.k === 'park') n.parks = list(n.parks, e);
    else if (e.k === 'memo') n.memos = list(n.memos, e);
    else if (e.k === 'day') n.days = { ...n.days, [e.date]: merge(n.days[e.date], e) as DayLog };
    else if (e.k === 'me') n.me = merge(n.me, e) as Profile;
    else if (e.k === 'live') n.live = merge(n.live, e) as Live;
  }
  return n;
}
/** 방금 한 동작 되돌리기: before는 동작 직전의 상태, es는 그 동작이 바꾼 것들 */
export function undo(before: State, es: Entity[]): Entity[] {
  const old = new Map(entities(before).map((e) => [e.id, e]));
  return es.map((e): Entity => {
    const o = old.get(e.id);
    if (e.k === 'day') {
      const was = (o as DayLog | undefined) ?? { ...e, ev: [], sky: undefined, skyAt: undefined, closed: undefined, line: undefined };
      const keep = new Set(was.ev.map((x) => x.i));
      return up(was, { ev: was.ev, cut: [...(was.cut ?? []), ...e.ev.flatMap((x) => (x.i && !keep.has(x.i) ? [x.i] : []))] });
    }
    return o ? up(o, {}) : remove(e);
  });
}
export const entities = (s: State): Entity[] => [s.me, s.live, ...s.tasks, ...Object.values(s.days), ...s.watches, ...s.finds, ...s.parks, ...s.memos];
