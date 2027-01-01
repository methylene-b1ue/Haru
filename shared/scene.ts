import type { Cat, Day, DayLog, Ev, Sky } from './types.ts';
import { minOfDay } from './time.ts';

/** 하루 한 일이 그날의 풍경에 무엇으로 그려지는지. 화면 그림과 글 설명이 같은 표를 쓴다. */
export type Thing = 'house' | 'pine' | 'boat' | 'lantern' | 'stones' | 'bird' | 'persimmon' | 'kite' | 'flower' | 'fire' | 'pair';
export const THING: Record<Cat, Thing> = { home: 'house', body: 'pine', work: 'boat', study: 'lantern', admin: 'stones', people: 'bird', money: 'persimmon', joy: 'kite' };
export const THING_NAME: Record<Thing, [one: string, unit: string]> = {
  house: ['불 켜진 집', '채'], pine: ['소나무', '그루'], boat: ['돛단배', '척'], lantern: ['풍등', '개'], stones: ['돌탑', '기'], bird: ['새', '마리'],
  persimmon: ['감나무', '그루'], kite: ['연', '개'], flower: ['꽃', '송이'], fire: ['모닥불', '개'], pair: ['나란히 앉은 두 사람', ''],
};
export type Terrain = 'peaks' | 'sea' | 'hills' | 'river' | 'fields';
const TERRAINS: Terrain[] = ['peaks', 'sea', 'hills', 'river', 'fields'];

export interface Scene {
  seed: number;
  terrain: Terrain;
  month: number;
  sky: Sky;
  /** 빛의 시각 (자정부터의 분) */
  m: number;
  things: { k: Thing; small?: boolean }[];
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

export function thingOf(e: Ev): Scene['things'][number] | null {
  if (e.type === 'done' || e.type === 'part') return { k: THING[e.cat ?? 'work'], small: e.size === 'tiny' || e.type === 'part' };
  if (e.type === 'care') return { k: 'flower' };
  if (e.type === 'rest') return { k: 'fire' };
  return null;
}

/** 그날의 풍경. 아무것도 안 한 날도 날씨와 땅이 있는 온전한 그림이다 */
export function sceneOf(date: Day, log: DayLog | undefined, m?: number): Scene {
  const h = hash('haru' + date);
  const things = (log?.ev ?? []).flatMap((e) => thingOf(e) ?? []);
  // 빛은 그날 가장 많이 움직인 시각을 따른다
  const ts = (log?.ev ?? []).filter((e) => e.type !== 'stuck' && e.type !== 'gone').map((e) => minOfDay(e.t)).sort((a, b) => a - b);
  const light = m ?? ts[ts.length >> 1] ?? [420, 720, 1010, 1110][h % 4];
  return { seed: h, terrain: TERRAINS[h % 5], month: +date.slice(5, 7), sky: log?.sky ?? 'cloud', m: light, things };
}

const SKY_SAY: Record<Sky, string> = { clear: '맑은', cloud: '구름 낀', grey: '흐린', rain: '비 오는', fog: '안개 낀' };
const LAND: Record<Terrain, string> = { peaks: '다섯 봉우리', sea: '섬이 있는 바다', hills: '둥근 언덕', river: '강가', fields: '다랑논' };
/** 그림을 볼 수 없는 사람에게도 같은 하루를 */
export function sayScene(s: Scene): string {
  const n = new Map<Thing, number>();
  for (const t of s.things) n.set(t.k, (n.get(t.k) ?? 0) + 1);
  const xs = [...n].map(([k, c]) => (k === 'pair' ? THING_NAME[k][0] : `${THING_NAME[k][0]} ${c}${THING_NAME[k][1]}`));
  const snow = s.sky === 'rain' && (s.month === 12 || s.month <= 2);
  return `${snow ? '눈 오는' : SKY_SAY[s.sky]} ${LAND[s.terrain]}${xs.length ? '. ' + xs.join(', ') : ''}`;
}
