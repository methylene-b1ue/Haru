import type { Day, LT, Profile } from './types.ts';

/** 벽시계 시각을 분 단위 정수로 다룬다 (시간대 개념 없음). */
export const toMin = (t: LT): number =>
  Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13) || 0, +t.slice(14, 16) || 0) / 60000;

export const fromMin = (m: number): LT => new Date(Math.round(m) * 60000).toISOString().slice(0, 16);

export const add = (t: LT, min: number): LT => fromMin(toMin(t) + min);
/** b - a (분) */
export const diff = (a: LT, b: LT): number => toMin(b) - toMin(a);
export const dayOf = (t: LT): Day => t.slice(0, 10);
export const at = (d: Day, min: number): LT => add(d + 'T00:00', min);
export const minOfDay = (t: LT): number => +t.slice(11, 13) * 60 + +t.slice(14, 16);
export const addDays = (d: Day, n: number): Day => at(d, n * 1440).slice(0, 10);
export const dayDiff = (a: Day, b: Day): number => Math.round(diff(a + 'T00:00', b + 'T00:00') / 1440);
export const dow = (d: Day): number => new Date(d + 'T00:00Z').getUTCDay();
export const ymd = (y: number, m: number, d: number): Day => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
export const lastDom = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

const fmts = new Map<string, Intl.DateTimeFormat>();
/** 실제 시각 → 해당 시간대의 벽시계 */
export function nowIn(tz: string, ms = Date.now()): LT {
  let f = fmts.get(tz);
  if (!f) {
    const o = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
    try {
      f = new Intl.DateTimeFormat('en-CA', { ...o, timeZone: tz });
    } catch {
      f = new Intl.DateTimeFormat('en-CA', { ...o, timeZone: 'Asia/Seoul' });
    }
    fmts.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(ms)) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** 벽시계 → epoch ms (시간대 오프셋을 한 번 되돌려 계산) */
export function epochIn(tz: string, t: LT): number {
  const guess = toMin(t) * 60000;
  const off = toMin(nowIn(tz, guess)) * 60000 - guess;
  return guess - off;
}

/** 자는 시각이 자정을 넘기면 24시간 뒤로 본다 */
export const sleepMin = (me: Pick<Profile, 'wake' | 'sleep'>): number => (me.sleep <= me.wake ? me.sleep + 1440 : me.sleep);

/**
 * 생활 기준 날짜. 새벽 1시에 깨어 있으면 아직 '어제'다.
 * 늦게 자는 사람의 하루가 자정에 끊기지 않게 한다.
 */
export function lifeDay(now: LT, me: Pick<Profile, 'wake' | 'sleep'>): Day {
  const over = sleepMin(me) - 1440;
  const edge = Math.max(240, Math.min(over > 0 ? over + 90 : 240, Math.max(240, me.wake - 60)));
  return minOfDay(now) < edge ? addDays(dayOf(now), -1) : dayOf(now);
}

const WD = '일월화수목금토';
export const weekday = (d: Day): string => WD[dow(d)];

export function clock(t: LT): string {
  const h = +t.slice(11, 13);
  const m = +t.slice(14, 16);
  const ap = h < 5 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (h === 0 && m === 0) return '자정';
  return `${ap} ${h12}시${m ? ` ${m}분` : ''}`;
}
export const hhmm = (t: LT): string => `${+t.slice(11, 13)}:${t.slice(14, 16)}`;

export function span(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}

export function when(t: LT, now: LT, withTime = true): string {
  const d = dayDiff(dayOf(now), dayOf(t));
  const time = withTime && t.slice(11) !== '23:59' ? ' ' + clock(t) : '';
  const wk = Math.floor((dayDiff(dayOf(now), dayOf(t)) + ((dow(dayOf(now)) + 6) % 7)) / 7);
  let head: string;
  if (d === 0) head = '오늘';
  else if (d === 1) head = '내일';
  else if (d === 2) head = '모레';
  else if (d === -1) head = '어제';
  else if (d > 0 && wk === 0) head = `이번 주 ${weekday(dayOf(t))}요일`;
  else if (d > 0 && wk === 1) head = `다음 주 ${weekday(dayOf(t))}요일`;
  else head = `${+t.slice(5, 7)}월 ${+t.slice(8, 10)}일`;
  return head + time;
}

export function dday(t: LT, now: LT): string {
  const d = dayDiff(dayOf(now), dayOf(t));
  return d === 0 ? '오늘까지' : d > 0 ? `${d}일 남음` : `${-d}일 지남`;
}

// ── 공휴일 (양력 고정 + 음력 명절·대체공휴일은 아는 해만) ─────────────────
const FIXED = ['01-01', '03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'];
const LUNAR: Record<number, string[]> = {
  2026: ['02-16', '02-17', '02-18', '03-02', '05-24', '05-25', '08-17', '09-24', '09-25', '09-26', '10-05'],
  2027: ['02-06', '02-07', '02-08', '02-09', '05-13', '08-16', '09-14', '09-15', '09-16', '10-04', '10-11', '12-27'],
};
export const isOff = (d: Day): boolean =>
  dow(d) === 0 || dow(d) === 6 || FIXED.includes(d.slice(5)) || !!LUNAR[+d.slice(0, 4)]?.includes(d.slice(5));
/** 기한이 쉬는 날이면 다음 영업일로 (국세기본법·지방세기본법의 기한 특례) */
export function rollOver(d: Day): Day {
  let x = d;
  while (isOff(x)) x = addDays(x, 1);
  return x;
}
