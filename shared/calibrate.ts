import type { Cat, DayLog, Ev, State } from './types.ts';

/**
 * 계획 오류 보정. 사람은 대체로 걸릴 시간을 짧게 잡는다.
 * 기록이 없을 때는 1.3배로 시작해, 실제 기록이 쌓일수록 본인 값으로 옮겨간다
 * (로그 비율의 수축 추정: 사전 표본 4개).
 */
const PRIOR = Math.log(1.3);
const PRIOR_N = 4;

const ratios = (days: Record<string, DayLog>, cat?: Cat): number[] => {
  const out: number[] = [];
  for (const d of Object.values(days))
    for (const e of d.ev)
      if (e.type === 'done' && e.min && e.est && e.est >= 3 && (!cat || e.cat === cat)) out.push(Math.log(Math.min(5, Math.max(0.2, e.min / e.est))));
  return out;
};

export function factor(days: Record<string, DayLog>, cat?: Cat): number {
  const all = ratios(days);
  const allMean = (all.reduce((a, b) => a + b, 0) + PRIOR * PRIOR_N) / (all.length + PRIOR_N);
  if (!cat) return clampF(Math.exp(allMean));
  const own = ratios(days, cat);
  return clampF(Math.exp((own.reduce((a, b) => a + b, 0) + allMean * PRIOR_N) / (own.length + PRIOR_N)));
}
const clampF = (x: number) => Math.min(3, Math.max(0.6, x));

export const real = (min: number, f: number): number => Math.max(1, min <= 5 ? Math.round(min * Math.min(f, 1.5)) : Math.round((min * f) / 5) * 5);

/** 시작이 잘 되는 시간대 (시 → 0..1). 기록이 없으면 평평하다 */
export function startCurve(days: Record<string, DayLog>): number[] {
  const h = new Array(24).fill(1);
  for (const d of Object.values(days)) for (const e of d.ev) if (e.type === 'start' || e.type === 'done') h[+e.t.slice(11, 13)] += 1;
  const s = h.map((v, i) => v * 0.5 + h[(i + 23) % 24] * 0.25 + h[(i + 1) % 24] * 0.25);
  const mx = Math.max(...s);
  return s.map((v) => v / mx);
}

export interface Insight {
  key: string;
  text: string;
  sub: string;
}

/** 데이터가 충분할 때만 말한다 */
export function insights(s: State): Insight[] {
  const out: Insight[] = [];
  const evs: Ev[] = Object.values(s.days).flatMap((d) => d.ev);
  const timed = evs.filter((e) => e.type === 'done' && e.min && e.est && e.est >= 3);
  if (timed.length >= 5) {
    const f = factor(s.days);
    const m = Math.round(30 * f);
    out.push(
      f > 1.1
        ? { key: 'time', text: `나의 30분은 실제로 ${m}분이에요`, sub: `기록 ${timed.length}번으로 알게 됐어요. 계획은 이미 ${m}분으로 잡고 있어요.` }
        : f < 0.9
          ? { key: 'time', text: `생각보다 빨리 끝내요. 30분 일이 ${m}분이면 돼요`, sub: `기록 ${timed.length}번으로 알게 됐어요.` }
          : { key: 'time', text: '걸릴 시간을 꽤 정확히 알아요', sub: `기록 ${timed.length}번의 평균이 예상과 거의 같아요.` },
    );
  }
  const starts = evs.filter((e) => e.type === 'start' || e.type === 'done');
  if (starts.length >= 8) {
    const c = startCurve(s.days);
    let best = 0;
    for (let i = 5; i < 24; i++) if (c[i] + c[(i + 1) % 24] > c[best] + c[(best + 1) % 24]) best = i;
    out.push({ key: 'hour', text: `${best}시에서 ${best + 2}시 사이에 시작이 잘 돼요`, sub: '그래서 마음먹어야 하는 일은 이 시간에 놓아둬요.' });
  }
  const stuck = evs.filter((e) => e.type === 'stuck' && e.why);
  if (stuck.length >= 4) {
    const cnt: Record<string, number> = {};
    for (const e of stuck) cnt[e.why!] = (cnt[e.why!] ?? 0) + 1;
    const [why, k] = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    const say: Record<string, string> = {
      big: '너무 커 보일 때', where: '어디서부터인지 모를 때', fear: '불안하거나 하기 싫을 때', tired: '기운이 없을 때', perfect: '잘하고 싶을 때', away: '딴 데로 샜을 때',
    };
    if (say[why]) out.push({ key: 'stuck', text: `${say[why]} 가장 자주 멈춰요`, sub: `막혔다고 알려준 ${stuck.length}번 중 ${k}번이에요. 의지가 아니라 패턴이에요.` });
  }
  const tiny = evs.filter((e) => e.type === 'done' || e.type === 'part');
  const small = tiny.filter((e) => e.size === 'tiny' || e.type === 'part');
  if (small.length >= 3) out.push({ key: 'tiny', text: `작게라도 한 일이 ${small.length}번 있어요`, sub: '안 한 것과는 전혀 다른 일이에요.' });
  return out;
}
