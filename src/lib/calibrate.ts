import type { Lap } from './types';

/**
 * 시간 안경: "10분이면 돼"라는 감각과 실제 걸린 시간의 차이.
 * 기록이 모자랄 때는 1.3배(계획 오류를 고려한 보수적 기본값)에서 시작해 기록이 쌓일수록 개인 값으로 옮겨간다.
 */
export const BASE = 1.3;
const PRIOR = 4; // 기본값을 기록 4개만큼의 무게로 본다

export function factor(laps: Lap[], kind?: Lap['kind']): number {
  const use = (kind ? laps.filter((l) => l.kind === kind) : laps)
    .filter((l) => l.guess > 0 && l.actual > 0)
    .slice(-20)
    .map((l) => Math.min(4, Math.max(0.25, l.actual / l.guess)));
  if (!use.length) return kind ? factor(laps) : BASE;
  // 비율은 로그에서 평균 낸다 (2배 늦음과 절반 빠름이 상쇄되도록)
  const sum = use.reduce((a, r) => a + Math.log(r), 0) + PRIOR * Math.log(BASE);
  return Math.min(3, Math.max(0.7, Math.exp(sum / (use.length + PRIOR))));
}

export const enough = (laps: Lap[]) => laps.length >= 3;

export const stretch = (min: number, f: number) => Math.max(1, Math.round(min * f));
