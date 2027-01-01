import type { Entity, LT, Sky, State } from './types.ts';
import * as act from './act.ts';
import { makeTask } from './capture.ts';
import { civicDue, civicFinding } from './civic.ts';
import { diff, lifeDay, at } from './time.ts';
import { share } from './plan.ts';
import { factor, real } from './calibrate.ts';

/** 알림 버튼 하나를 상태 변화로 바꾼다. 앱을 열지 않아도 대답이 된다. */
const CARE: Record<string, string> = { meal: '끼니 챙기기', water: '물 한 컵', move: '자리에서 일어나기', wash: '씻기' };
export function perform(s: State, a: string, id: string | undefined, now: LT): Entity[] {
  const t = s.tasks.find((x) => x.id === id && !x.del);
  const f = s.live.focus;
  if (a.startsWith('sky:')) return [act.setSky(s, a.slice(4) as Sky, now)];
  if (a.startsWith('care:')) return [act.care(s, now, CARE[a.slice(5)] ?? '몸 챙기기', a.slice(5))];
  switch (a) {
    case 'med': {
      const m = s.me.meds.find((x) => x.id === id);
      return m ? [act.care(s, now, m.name, m.id)] : [];
    }
    case 'start':
      return t ? act.start(s, t, 'base', real(share(t, 'base'), factor(s.days, t.cat)), now) : [];
    case 'tiny':
      return t ? act.finish(s, t, now, { size: 'tiny', whole: false, min: t.tiny.min, est: t.tiny.min }) : [];
    case 'done':
      return t ? act.finish(s, t, now, f?.id === t.id ? { min: Math.max(1, diff(f.start, now)), est: share(t, f.size), size: f.size } : {}) : [];
    case 'more10':
      return f ? [act.touch(s.live, { focus: { ...f, plan: Math.max(diff(f.start, now), f.plan) + 10 } })] : [];
    case 'snooze60':
      return t ? act.later(s, t, now, 'hour') : [];
    case 'evening':
      return t ? act.later(s, t, now, 'evening') : [];
    case 'tomorrow':
      return t ? act.later(s, t, now, 'tomorrow') : [];
    case 'keep': {
      const x = s.finds.find((y) => y.id === id && y.state === 'new');
      return x ? act.accept(x, now) : [];
    }
    case 'parkno':
    case 'parkyes': {
      const p = s.parks.find((y) => y.id === id && y.state === 'wait');
      if (!p) return [];
      const out: Entity[] = [act.touch(p, { state: a === 'parkyes' ? 'yes' : 'no' })];
      if (a === 'parkyes') out.push(makeTask({ type: 'task', title: p.text }, now));
      return out;
    }
  }
  return [];
}

/** 하루에 한 번 도는 집안일: 지난 일 정리 + 새로 다가온 행정 일정 */
export function housekeeping(s: State, now: LT): Entity[] {
  const out = act.sweep(s, now);
  if (s.me.onboarded)
    for (const h of civicDue(s.me, now)) {
      const id = 'c:' + h.key;
      if (!s.finds.some((x) => x.id === id)) out.push({ ...civicFinding(h, now), id, u: Date.now() });
    }
  // 지난 마감의 제안은 치운다
  for (const f of s.finds) if (!f.del && f.state === 'new' && f.due && f.due < at(lifeDay(now, s.me), 0)) out.push(act.touch(f, { state: 'dropped' }));
  return out;
}
