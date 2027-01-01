import type { Block, DayLog, LT, Plan, Size, Sky, State, Task } from './types.ts';
import { add, addDays, at, dayDiff, dayOf, diff, dow, lifeDay, sleepMin, toMin } from './time.ts';
import { factor, real, startCurve } from './calibrate.ts';

/** 마음 날씨 → 빈 시간 중 담을 비율, 담을 개수, 크기 */
export const SKY: Record<Sky, { name: string; fill: number; max: number; size: Size; say: string }> = {
  clear: { name: '맑음', fill: 0.55, max: 5, size: 'base', say: '하고 싶은 만큼 해봐요. 그래도 반은 비워둘게요.' },
  cloud: { name: '구름 조금', fill: 0.42, max: 4, size: 'base', say: '무난한 날이에요. 네 가지까지만 꺼낼게요.' },
  grey: { name: '흐림', fill: 0.28, max: 3, size: 'base', say: '오늘은 세 가지만. 나머지는 제가 들고 있을게요.' },
  rain: { name: '비', fill: 0.16, max: 2, size: 'tiny', say: '아주 작은 걸로 두 개만요. 쉬는 것도 오늘 일이에요.' },
  fog: { name: '안개', fill: 0.1, max: 1, size: 'tiny', say: '딱 하나만 보여줄게요. 나머진 안 보여도 괜찮아요.' },
};
export const skyOf = (d?: DayLog): Sky => d?.sky ?? 'cloud';

/** 한 번에 앉아 있는 상한. 긴 일은 오늘 몫만 꺼낸다 */
const SIT = 35;

export function repeatsOn(t: Task, date: string): boolean {
  if (!t.rep) return false;
  if (t.rep.dom) {
    const last = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate();
    return +date.slice(8) === Math.min(t.rep.dom, last);
  }
  if (t.rep.every && t.rep.from) {
    const mon = (d: string) => addDays(d, -((dow(d) + 6) % 7));
    if ((((dayDiff(mon(t.rep.from), mon(date)) / 7) % t.rep.every) + t.rep.every) % t.rep.every) return false;
  }
  return !t.rep.days?.length || t.rep.days.includes(dow(date));
}

/** 오늘 꺼내도 되는 일인가 */
export function available(t: Task, now: LT, date: string): boolean {
  if (t.status !== 'open' || t.del) return false;
  if (t.rep) return repeatsOn(t, date) && t.lastDone !== date && !(t.notBefore && t.notBefore > now);
  if (t.at) return false;
  return !t.notBefore || t.notBefore <= now;
}

/** 오늘 몫의 분 (보정 전) */
export function share(t: Task, size: Size): number {
  if (size === 'tiny') return t.tiny.min;
  const left = t.steps.length ? t.steps.filter((s) => !s.done).reduce((a, s) => a + s.min, 0) : t.min;
  return Math.min(SIT, Math.max(1, left || t.min));
}

export interface Scored {
  t: Task;
  score: number;
  reason: string;
}

export function score(t: Task, now: LT, sky: Sky, f = 1.3): Scored {
  let s = 8;
  let reason = '';
  if (t.due) {
    const d = dayDiff(dayOf(now), dayOf(t.due));
    const sits = Math.ceil((share(t, 'base') < SIT ? share(t, 'base') : t.min) * f / SIT);
    const slack = d - (sits - 1);
    const w = t.hard ? 1 : 0.62;
    const u = t.due < now ? 92 : slack <= 0 ? 100 : slack === 1 ? 78 : slack <= 3 ? 56 : slack <= 7 ? 34 : slack <= 14 ? 18 : 8;
    s = Math.max(s, u * w);
    if (d <= 0 && t.due >= now) reason = t.hard ? '오늘이 마감이에요' : '오늘 하기로 한 일이에요';
    else if (t.due < now) reason = '날짜가 지났지만 아직 할 수 있어요';
    else if (slack <= 3) reason = d === 1 ? '내일까지예요' : `${d}일 남았어요`;
  }
  if (t.rep) {
    s = Math.max(s, 40);
    reason ||= '늘 하던 일이에요';
  }
  if (t.mark) {
    s += 9;
    reason ||= '하다 멈춘 데가 있어요';
  }
  const low = sky === 'rain' || sky === 'fog' || sky === 'grey';
  s -= (t.energy - 1) * (low ? 9 : 3);
  if (share(t, 'base') <= 10) s += low ? 8 : 4;
  if (t.cat === 'body' || t.cat === 'joy') s += low ? 5 : 1;
  s += Math.min(6, t.moved * 1.5);
  s += Math.min(4, dayDiff(dayOf(t.born), dayOf(now)) * 0.2);
  if (!reason) reason = share(t, 'base') <= 10 ? '금방 끝나요' : low ? '오늘 기운에 맞는 걸로 골랐어요' : '지금 하기 좋은 일이에요';
  return { t, score: s, reason };
}

export function plan(s: State, now: LT): Plan {
  const date = lifeDay(now, s.me);
  const log = s.days[date];
  const sky = skyOf(log);
  const conf = SKY[sky];
  const end = at(date, sleepMin(s.me) - 45);
  const begin = now > at(date, s.me.wake) ? now : at(date, s.me.wake);
  const blocks: Block[] = [];

  // ── 1. 정해진 약속 + 준비·이동
  const fixed: Block[] = [];
  for (const t of s.tasks) {
    if (t.del || t.status !== 'open' || !t.at || lifeDay(t.at, s.me) !== date) continue;
    const e = add(t.at, t.min);
    fixed.push({ kind: 'event', id: t.id, title: t.title, start: t.at, end: e, min: t.min, cat: t.cat });
    if (t.travel) {
      const out = add(t.at, -t.travel);
      fixed.push({ kind: 'travel', id: t.id, title: '나가기', start: out, end: t.at, min: t.travel, cat: t.cat });
      fixed.push({ kind: 'prep', id: t.id, title: '나갈 준비', start: add(out, -prepMin(s)), end: out, min: prepMin(s), cat: t.cat });
    }
  }
  for (const w of s.watches)
    if (!w.del && w.type === 'ics')
      for (const e of w.events ?? []) if (lifeDay(e.at, s.me) === date) fixed.push({ kind: 'calendar', id: e.uid, title: e.title, start: e.at, end: add(e.at, e.min), min: e.min, cat: 'work' });
  fixed.sort((a, b) => a.start.localeCompare(b.start));
  blocks.push(...fixed);

  // ── 2. 빈 시간
  type Gap = { a: number; b: number };
  let gaps: Gap[] = [];
  let cur = toMin(begin);
  const fin = toMin(end);
  for (const f of fixed) {
    const a = toMin(f.start);
    const b = toMin(f.end);
    if (b <= cur) continue;
    if (a - 5 > cur) gaps.push({ a: cur, b: Math.min(fin, a - 5) });
    cur = Math.max(cur, b + 10);
  }
  if (cur < fin) gaps.push({ a: cur, b: fin });
  gaps = gaps.filter((g) => g.b - g.a >= 5);
  const free = gaps.reduce((a, g) => a + g.b - g.a, 0);
  const awake = Math.max(0, fin - toMin(begin));

  // ── 3. 후보 점수
  const mult = factor(s.days);
  const cands = s.tasks.filter((t) => available(t, now, date)).map((t) => score(t, now, sky, mult)).sort((a, b) => b.score - a.score || a.t.born.localeCompare(b.t.born));

  const doneToday = log?.ev.filter((e) => e.type === 'done' || e.type === 'part').length ?? 0;
  const cap = Math.max(free * conf.fill, 5);
  const room = Math.max(1, conf.max - Math.floor(doneToday / 2));
  const curve = startCurve(s.days);
  let used = 0;
  let count = 0;
  const placed: { b: Block; sc: number }[] = [];
  const held: string[] = [];

  const sizeFor = (x: Scored): Size => {
    if (x.t.size) return x.t.size;
    const must = x.t.hard && x.t.due && diff(now, x.t.due) <= 2 * 1440;
    if (must) return 'base';
    if (conf.size === 'tiny') return 'tiny';
    if (sky === 'grey' && x.t.energy === 3) return 'tiny';
    return x.t.moved >= 3 ? 'tiny' : 'base';
  };

  const put = (x: Scored, m: number, size: Size, pinned: boolean) => {
    // 자리: 직접 고른 시각 > 첫 일은 지금 > 시작이 잘 되는 시간
    let bestG = -1;
    let bestA = 0;
    let bestV = -Infinity;
    const want = x.t.slot && (x.t.slot.d === date || (x.t.rep && !x.t.slot.d)) ? toMin(at(date, x.t.slot.m < 240 && s.me.wake > 240 ? x.t.slot.m + 1440 : x.t.slot.m)) : undefined;
    const limit = x.t.due && dayOf(x.t.due) <= dayOf(add(end, 0)) && x.t.due > now ? toMin(x.t.due) : Infinity;
    for (let i = 0; i < gaps.length; i++) {
      const g = gaps[i];
      const last = Math.min(g.b, limit) - m;
      for (let a = g.a; a <= last; a += 15) {
        let v: number;
        if (want !== undefined) v = -Math.abs(a - want);
        else {
          const h = Math.floor((a % 1440) / 60);
          v = curve[h] * 20 * (x.t.energy - 0.5) - (a - toMin(begin)) / (count === 0 ? 2 : 18);
          if (limit < Infinity) v -= (a - toMin(begin)) / 10;
        }
        if (v > bestV) [bestV, bestG, bestA] = [v, i, a];
      }
    }
    if (bestG < 0) return false;
    if (want !== undefined && want > bestA && want + m <= gaps[bestG].b) bestA = want;
    const g = gaps[bestG];
    const rest = m >= 25 ? 15 : 10;
    gaps.splice(bestG, 1, { a: g.a, b: bestA - 5 }, { a: bestA + m + rest, b: g.b });
    gaps = gaps.filter((y) => y.b - y.a >= 5);
    const start = add(begin, bestA - toMin(begin));
    placed.push({ b: { kind: 'task', id: x.t.id, title: x.t.title, start, end: add(start, m), min: m, size, cat: x.t.cat, pinned }, sc: x.score });
    used += m;
    return true;
  };

  // 직접 시각을 고른 일을 먼저 앉힌다
  const order = [...cands].sort((a, b) => +!!pin(b.t, date) - +!!pin(a.t, date));
  for (const x of order) {
    const size = sizeFor(x);
    const m = real(share(x.t, size), factor(s.days, x.t.cat));
    const pinned = pin(x.t, date);
    const must = !!(x.t.hard && x.t.due && diff(now, x.t.due) <= 1440) || pinned;
    if (!must && (count >= room || (used + m > cap && count > 0))) {
      held.push(x.t.id);
      continue;
    }
    if (put(x, m, size, pinned)) count += x.t.rep && m <= 5 ? 0 : 1;
    else held.push(x.t.id);
  }
  placed.sort((a, b) => a.b.start.localeCompare(b.b.start));

  // ── 4. 지금 하나: 진행 시각이 된 일 > 가장 이른 일
  const due = placed.find((p) => p.b.pinned && diff(now, p.b.start) <= 5) ?? placed[0];
  const pick = due ? cands.find((c) => c.t.id === due.b.id) : cands[0];
  const nextFixed = fixed.find((f) => f.end > now);
  const tight = nextFixed && diff(now, nextFixed.start) < 10;
  blocks.push(...placed.map((p) => p.b));
  blocks.sort((a, b) => a.start.localeCompare(b.start));
  const queue = [...placed.map((p) => p.b.id), ...held];
  return {
    date,
    blocks,
    one: pick && !tight && now < add(end, 45) ? { id: pick.t.id, size: due?.b.size ?? sizeFor(pick), reason: pick.reason } : undefined,
    queue: [...new Set(queue)],
    awake,
    free,
    used,
    held,
  };
}

const pin = (t: Task, date: string) => !!t.slot && (t.slot.d === date || (!!t.rep && !t.slot.d));
/** 나갈 준비: 시간을 짧게 보는 사람일수록 넉넉하게 */
export const prepMin = (s: State): number => (s.me.hard.includes('time') ? 40 : 30);

/** 다음 약속까지 */
export function nextEvent(p: Plan, now: LT): Block | undefined {
  return p.blocks.find((b) => b.kind !== 'task' && b.end > now);
}
