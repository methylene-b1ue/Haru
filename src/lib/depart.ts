import type { Appt, Lap, PrepStep } from './types';
import { factor, stretch } from './calibrate';
import { MIN } from './time';

/**
 * 약속 시각에서 거꾸로 센다.
 *   준비 시작 ← 준비(내 속도로 보정) ← 출발 ← 이동(보정) ← 여유 ← 약속
 */
export interface Plan {
  prepAt: number;
  leaveAt: number;
  arriveBy: number;
  prepMin: number; // 보정된 준비 시간
  travelMin: number;
  cushion: number;
}

const ARRIVE_EARLY = 5;

export function plan(a: Appt, laps: Lap[]): Plan {
  const pf = factor(laps, 'prep');
  const trips = laps.filter((l) => l.kind === 'travel');
  const tf = trips.length >= 2 ? Math.min(1.6, Math.max(1, factor(trips))) : 1.1;
  const prepMin = a.prep.reduce((s, p) => s + stretch(p.min, pf), 0);
  const travelMin = a.out ? stretch(a.travelMin, tf) : 0;
  const cushion = a.out ? ARRIVE_EARLY : 2;
  const arriveBy = a.at - cushion * MIN;
  const leaveAt = arriveBy - travelMin * MIN;
  return { prepAt: leaveAt - prepMin * MIN, leaveAt, arriveBy, prepMin, travelMin, cushion };
}

export interface Live {
  /** 남은 준비를 다 하고 나가면 몇 분이 남는가 (음수면 모자람) */
  slackMin: number;
  remainMin: number;
  /** 모자랄 때 건너뛰면 제시간에 닿는 것들 */
  drop: PrepStep[];
  /** 다 건너뛰어도 늦는 시간 (분) */
  lateMin: number;
}

export function live(a: Appt, laps: Lap[], now: number): Live {
  const p = plan(a, laps);
  const pf = factor(laps, 'prep');
  const left = a.prep.filter((s) => !s.done && !s.skipped);
  const remainMin = left.reduce((s, x) => s + stretch(x.min, pf), 0);
  // 이동 시간을 지키고 여유 시간까지 쓰면 닿을 수 있는 마지막 출발
  const lastLeave = a.at - p.travelMin * MIN;
  const slackMin = Math.floor((p.leaveAt - now) / MIN) - remainMin;
  const hard = Math.floor((lastLeave - now) / MIN);
  const drop: PrepStep[] = [];
  let need = remainMin - hard;
  for (const s of left.filter((x) => x.skippable).sort((x, y) => y.min - x.min)) {
    if (need <= 0) break;
    drop.push(s);
    need -= stretch(s.min, pf);
  }
  return { slackMin, remainMin, drop, lateMin: Math.max(0, need) };
}

export type Phase = 'far' | 'soon' | 'prep' | 'travel' | 'past';

export function phase(a: Appt, laps: Lap[], now: number): Phase {
  if (a.state === 'arrived' || a.state === 'cancelled') return 'past';
  if (a.state === 'travelling') return now > a.at + 90 * MIN ? 'past' : 'travel';
  const p = plan(a, laps);
  if (now > a.at + 20 * MIN) return 'past';
  if (now >= p.prepAt - 5 * MIN || a.state === 'preparing') return 'prep';
  if (now >= p.prepAt - 90 * MIN) return 'soon';
  return 'far';
}

export function lateMessage(min: number, close: boolean): string {
  const r = Math.max(5, Math.ceil(min / 5) * 5);
  return close
    ? `미안, 나 ${r}분 정도 늦을 것 같아. 먼저 들어가 있어줘. 지금 가고 있어!`
    : `안녕하세요, 죄송하지만 ${r}분 정도 늦을 것 같습니다. 최대한 빨리 가겠습니다.`;
}
