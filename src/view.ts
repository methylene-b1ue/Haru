import type { Cat, LT, Plan, State, Task } from '../shared/types.ts';
import { add, at, diff, lifeDay, sleepMin } from '../shared/time.ts';
import { comeback } from '../shared/act.ts';
import { plan, prepMin, SKY, skyOf } from '../shared/plan.ts';

/** '지금' 화면이 보여줄 단 한 가지를 고른다 */
export type View =
  | { k: 'done'; d: Done }
  | { k: 'comeback'; away: number; keep: Task[]; shelve: Task[] }
  | { k: 'leave'; t: Task; leave: LT; from: LT }
  | { k: 'after'; t: Task }
  | { k: 'sky' }
  | { k: 'night' }
  | { k: 'closed' }
  | { k: 'task'; t: Task; p: Plan }
  | { k: 'rest'; until: LT }
  | { k: 'enough'; did: number; left: number }
  | { k: 'empty' };

/** 방금 끝낸 것 */
export interface Done {
  id: string;
  title: string;
  cat: Cat;
  tiny: boolean;
  /** 걸린 분, 예상했던 분, 다음에 잡을 분 */
  min?: number;
  plan: number;
  next?: number;
}
export interface Session {
  done?: Done;
  away: number;
  /** 날씨 묻기를 건너뜀 (날짜) */
  noSky?: string;
  /** 담은 만큼 한 뒤에도 더 하기로 함 */
  more?: string;
  restUntil?: LT;
  /** 이 일 말고 다른 것 */
  skip: string[];
}

export function view(s: State, now: LT, x: Session): View {
  const date = lifeDay(now, s.me);
  const log = s.days[date];
  const open = s.tasks.filter((t) => !t.del && t.status === 'open');
  const dealt = (id: string) => log?.ev.some((e) => e.id === id && (e.type === 'start' || e.type === 'done' || e.type === 'gone'));

  // 약속은 무엇보다 먼저
  const soon = open.filter((t) => t.at && t.at > now).sort((a, b) => a.at!.localeCompare(b.at!))[0];
  if (soon && !dealt(soon.id)) {
    const leave = add(soon.at!, -(soon.travel ?? 0));
    const from = add(leave, soon.travel ? -prepMin(s) : -10);
    if (now >= from) return { k: 'leave', t: soon, leave, from };
  }
  if (x.done) return { k: 'done', d: x.done };
  if (x.away >= 2) {
    const c = comeback(s, now);
    if (c.keep.length + c.shelve.length > 0) return { k: 'comeback', away: x.away, ...c };
  }
  const past = open.find((t) => t.at && add(t.at, t.min) <= now && diff(add(t.at, t.min), now) < 360 && !log?.ev.some((e) => e.id === t.id && (e.type === 'done' || e.type === 'gone')));
  if (past) return { k: 'after', t: past };

  if (x.restUntil && x.restUntil > now) return { k: 'rest', until: x.restUntil };
  const sleep = at(date, sleepMin(s.me));
  if (log?.closed) return { k: 'closed' };
  if (now >= add(sleep, -60)) return { k: 'night' };
  // 잠들 때가 가까우면 오늘 담을 양을 물을 까닭이 없다
  if (!log?.sky && x.noSky !== date && open.length && diff(now, sleep) > 150) return { k: 'sky' };

  const p = plan(s, now);
  const did = log?.ev.filter((e) => e.type === 'done' || e.type === 'part').length ?? 0;
  const conf = SKY[skyOf(log)];
  const ids = p.queue.filter((id) => !x.skip.includes(id));
  const first = p.one && !x.skip.includes(p.one.id) ? p.one.id : ids[0];
  const t = first ? open.find((y) => y.id === first) : undefined;
  const must = t?.hard && t.due && diff(now, t.due) < 1440;
  if (!t) return did ? { k: 'enough', did, left: p.queue.length } : { k: 'empty' };
  if (did >= conf.max && !must && x.more !== date) return { k: 'enough', did, left: p.queue.length };
  return { k: 'task', t, p };
}

/** 오늘 꺼낼 수 있는 시간대 안내에 쓰는 남은 깨어 있는 시간 */
export const wakeful = (s: State, now: LT): number => Math.max(0, diff(now, at(lifeDay(now, s.me), sleepMin(s.me))));
