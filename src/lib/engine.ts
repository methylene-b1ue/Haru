import type { Appt, Day, Energy, Kind, Lap, Rhythm, Size, Task, Cuts, Cut } from './types';
import { entryCuts, smaller } from './library';
import { factor, stretch } from './calibrate';
import { plan, phase } from './depart';
import { HOUR, MIN, atTime, diffDays, parseYmd, ymd } from './time';

/**
 * 지금 하나: 고르는 일이 이미 힘든 사람 대신 고른다.
 * 규칙은 전부 여기 있고, 고른 이유를 항상 한 줄로 말한다.
 */
export interface Offer {
  key: string;
  title: string;
  kind: Kind;
  cuts: Cuts;
  size: Size;
  why: string;
  score: number;
  med?: boolean;
  special?: 'close-day' | 'rest';
}

export interface World {
  now: number;
  today: string;
  dayStart: number;
  wake: string;
  bed: string;
  tasks: Task[];
  rhythms: Rhythm[];
  appts: Appt[];
  day: Day;
  laps: Lap[];
  energy: Energy;
  /** key → 이 시각까지는 다시 꺼내지 않는다 */
  snoozed: Record<string, number>;
}

export const ENERGY_NAME = ['바닥', '낮음', '보통', '좋음'];
/** 기운에 따라 오늘 꺼내는 조각 수. 적게 잡는 게 실패를 줄인다. */
export const ROOM: Record<Energy, number> = { 0: 1, 1: 2, 2: 3, 3: 4 };

export function sizeFor(energy: Energy, kind: Kind, cuts: Cuts, freeMin: number, f: number): Size {
  let size: Size = energy === 0 ? 's' : energy === 1 ? 'm' : 'l';
  if (energy === 2 && cuts.l.min > 20) size = 'm';
  while (size !== 's' && stretch(cuts[size].min, f) > freeMin) size = smaller(size);
  return size;
}

/** 리듬이 오늘 열려 있는 시간대 */
export function rhythmWindow(r: Rhythm, w: Pick<World, 'today' | 'wake' | 'bed' | 'dayStart'>): [number, number] {
  const t = (s: string) => atTime(w.today, s, w.dayStart);
  const wake = t(w.wake);
  const bed = t(w.bed);
  switch (r.anchor) {
    case 'wake': return [wake - 2 * HOUR, wake + 4 * HOUR];
    case 'morning': return [wake - 2 * HOUR, Math.max(t('12:30'), wake + 4 * HOUR)];
    case 'noon': return [t('11:30'), t('15:30')];
    case 'evening': return [t('17:30'), t('21:30')];
    case 'bed': return [bed - 90 * MIN, bed + 3 * HOUR];
    case 'time': {
      const at = t(r.time ?? '09:00');
      return [at - 10 * MIN, at + 4 * HOUR];
    }
  }
}

export const rhythmToday = (r: Rhythm, today: string) => !r.paused && r.days.includes(parseYmd(today).getDay());
export const doneToday = (day: Day, id: string) => day.pieces.some((p) => p.src === id);

const since = (day: Day, re: RegExp): number | undefined => {
  const hit = [...day.pieces].reverse().find((p) => re.test(p.src ?? '') || re.test(p.title));
  return hit?.at;
};

export function nextAppt(w: Pick<World, 'appts' | 'laps' | 'now'>): Appt | undefined {
  return w.appts
    .filter((a) => phase(a, w.laps, w.now) !== 'past')
    .sort((a, b) => a.at - b.at)[0];
}

/** 다음에 꼭 움직여야 하는 시각까지 남은 분 */
export function freeMinutes(w: World): number {
  const a = nextAppt(w);
  const bed = atTime(w.today, w.bed, w.dayStart);
  const until = a ? plan(a, w.laps).prepAt : Infinity;
  const end = Math.min(until, bed > w.now ? bed : Infinity);
  return Math.max(1, Math.floor((end - w.now) / MIN));
}

export function offers(w: World): Offer[] {
  const out: Offer[] = [];
  const f = factor(w.laps);
  const free = freeMinutes(w);
  const e = w.energy;
  const size = (kind: Kind, cuts: Cuts) => sizeFor(e, kind, cuts, free, f);
  const push = (o: Omit<Offer, 'size'> & { size?: Size }) => {
    if ((w.snoozed[o.key] ?? 0) > w.now) return;
    out.push({ ...o, size: o.size ?? size(o.kind, o.cuts) });
  };
  const wake = atTime(w.today, w.wake, w.dayStart);
  const bed = atTime(w.today, w.bed, w.dayStart);

  for (const r of w.rhythms) {
    if (!rhythmToday(r, w.today) || doneToday(w.day, r.id)) continue;
    const [a, b] = rhythmWindow(r, w);
    if (w.now < a || w.now > b) continue;
    push({
      key: `rhythm:${r.id}`, title: r.title, kind: r.kind, cuts: r.cuts, med: r.med,
      size: r.med ? 'l' : undefined,
      score: r.med ? 100 : 72,
      why: r.med ? '약은 기억 대신 내가 맡을게요' : r.cue ? `${r.cue}, 이어서` : '늘 이맘때 하던 것',
    });
  }

  for (const t of w.tasks) {
    if (t.status === 'done' || t.status === 'let-go') continue;
    const left = t.due ? diffDays(w.today, t.due) : undefined;
    const isToday = t.status === 'today' && t.day === w.today;
    if (!isToday && (left === undefined || left > 1)) continue;
    let score = isToday ? 52 : 48;
    let why = '오늘 하기로 골라둔 것';
    if (left !== undefined && left <= 0) { score = 66; why = t.dueTime ? `오늘 ${t.dueTime}까지예요` : left < 0 ? '아직 늦지 않았을지도 몰라요' : '오늘까지예요'; }
    else if (left === 1) { score = Math.max(score, 56); why = '내일까지라 오늘 조금 건드려두면 편해요'; }
    if (t.cue) why = `${t.cue}, 하기로 한 것`;
    push({ key: `task:${t.id}`, title: t.title, kind: t.kind, cuts: t.cuts, score, why });
  }

  // 기본: 누구에게나 필요한데 이 병이 제일 먼저 잊게 만드는 것들
  const basic = (id: string, score: number, why: string, key = `basic:${id}`) => push({ key, ...entryTitle(id), score, why });
  const ate = since(w.day, /basic:eat|먹/);
  const drank = since(w.day, /basic:water|물 /);
  const washed = since(w.day, /basic:(shower|face|teeth)|씻|샤워|세수|양치/);
  const moved = since(w.day, /basic:(walk|stretch)|걷|산책|운동|나가/);
  const h = (x?: number) => (x ? (w.now - x) / HOUR : Infinity);
  const awake = (w.now - wake) / HOUR;
  const toBed = (bed - w.now) / HOUR;
  if (awake > -2 && toBed > 0.5) {
    if (h(drank) > 4) basic('water', awake < 2 ? 60 : 44, awake < 2 ? '자는 동안 몸이 말랐을 거예요' : '물 마신 지 꽤 됐어요');
    if (h(ate) > 5 && awake > 0.5) basic('eat', awake > 4 && !ate ? 64 : 55, ate ? '마지막 끼니가 꽤 지났어요' : '오늘 아직 먹은 기록이 없어요. 먹었다면 “했어요”');
    if (!washed && awake > 0.5 && awake < 9) basic(e <= 1 ? 'face' : 'shower', 42, '개운해지면 다음이 쉬워져요');
    if (h(moved) > 5 && awake > 2 && toBed > 3) basic(e === 0 ? 'stretch' : 'walk', 38, '몸이 먼저 움직이면 기분이 따라와요');
  }
  if (toBed <= 1.5 && !w.day.closedAt) {
    out.push({
      key: 'close-day', special: 'close-day', title: '하루 마무리하기', kind: 'rest', cuts: restCuts('하루 마무리하기'), size: 's',
      score: 74, why: '1분이면 돼요. 오늘의 조각보가 완성돼요',
    });
    if ((w.snoozed['close-day'] ?? 0) > w.now) out.pop();
  } else if (toBed <= 0.5) basic('sleep', 58, '내일의 나에게 주는 시간이에요');

  push({ key: 'rest', special: 'rest', title: '아무것도 안 하고 쉬기', kind: 'rest', cuts: restCuts('아무것도 안 하고 쉬기'), size: 's', score: 5, why: '급한 게 없어요. 쉬는 것도 한 조각이에요' });

  return out.sort((a, b) => b.score - a.score);
}

const restCuts = (title: string): Cuts => {
  const c: Cut = { title, min: 2, steps: [] };
  return { l: { ...c, min: 20 }, m: { ...c, min: 10 }, s: c };
};
const entryTitle = (id: string) => {
  const { kind, cuts } = entryCuts(id);
  return { title: cuts.l.title, kind, cuts };
};

/** 보따리에서 오늘 꺼낼 것을 고른다: 마감 → 가벼운 것 → 오래 기다린 것 */
export function pickToday(tasks: Task[], energy: Energy, today: string): Task[] {
  const already = tasks.filter((t) => t.status === 'today' && t.day === today);
  const room = Math.max(0, ROOM[energy] - already.length);
  const score = (t: Task) => {
    const left = t.due ? diffDays(today, t.due) : undefined;
    const due = left === undefined ? 0 : left <= 0 ? 100 : left <= 2 ? 60 : left <= 7 ? 20 : -10;
    const light = Math.max(0, 20 - t.cuts.m.min);
    const age = Math.min(15, diffDays(ymd(new Date(t.createdAt)), today));
    return due + light + age;
  };
  return tasks.filter((t) => t.status === 'bag').sort((a, b) => score(b) - score(a)).slice(0, room);
}
