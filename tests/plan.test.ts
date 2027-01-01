import { describe, expect, it } from 'vitest';
import * as act from '../shared/act.ts';
import { factor, insights, real } from '../shared/calibrate.ts';
import { makeTask, understand } from '../shared/capture.ts';
import { plan, score } from '../shared/plan.ts';
import { preview, tick, type Sent } from '../shared/nudge.ts';
import { add, diff } from '../shared/time.ts';
import type { Entity, LT, State, Task } from '../shared/types.ts';

const T = (d: string, h = '10:00') => `${d}T${h}`;
const D = '2027-01-04'; // 월
function world(lines: string[], now: LT, me: object = {}): State {
  let s = act.emptyState('Asia/Seoul');
  s = act.apply(s, [act.setMe(s, { onboarded: '2027-01-01T09:00', ...me })]);
  const ts = lines.flatMap((l) => understand(l, now)).map((x) => makeTask(x as never, now));
  return act.apply(s, ts);
}
const by = (s: State, t: string) => s.tasks.find((x) => x.title.includes(t))!;

describe('계획', () => {
  it('약속 전에 준비와 이동을 역산해 넣는다', () => {
    let s = world(['오늘 15시 치과', '설거지'], T(D));
    s = act.apply(s, [act.edit(by(s, '치과'), { travel: 40 })]);
    const p = plan(s, T(D));
    expect(p.blocks.filter((b) => b.id === by(s, '치과').id).map((b) => [b.kind, b.start.slice(11)])).toEqual([['prep', '13:50'], ['travel', '14:20'], ['event', '15:00']]);
    for (const a of p.blocks) for (const b of p.blocks) if (a !== b) expect(a.end <= b.start || b.end <= a.start).toBe(true);
  });
  it('마음 날씨가 나쁘면 개수도 크기도 줄고, 나머지는 들고 있는다', () => {
    const base = world(['설거지', '빨래', '이메일 답장', '공부', '운동', '장보기', '방 청소'], T(D));
    const n = (sky: 'clear' | 'rain' | 'fog') => plan(act.apply(base, [act.setSky(base, sky, T(D))]), T(D));
    const [a, b, c] = [n('clear'), n('rain'), n('fog')].map((p) => p.blocks.filter((x) => x.kind === 'task'));
    expect(a.length).toBeGreaterThan(b.length);
    expect(c).toHaveLength(1);
    expect(b.every((x) => x.size === 'tiny' && x.min <= 5)).toBe(true);
    expect(n('fog').held).toHaveLength(6);
  });
  it('비 오는 날에도 내일까지인 진짜 마감은 맨 앞, 원래 크기', () => {
    let s = world(['설거지', '1/5까지 등록금 납부'], T(D));
    s = act.apply(s, [act.setSky(s, 'rain', T(D))]);
    const p = plan(s, T(D));
    expect(p.one).toMatchObject({ id: by(s, '등록금').id, size: 'base' });
  });
  it('빈 시간을 꽉 채우지 않는다', () => {
    const s = world(Array.from({ length: 30 }, (_, i) => `업무 ${i} 40분`), T(D, '09:00'));
    const p = plan(s, T(D, '09:00'));
    expect(p.used).toBeLessThan(p.free * 0.6);
    expect(p.blocks.length).toBeLessThanOrEqual(5);
  });
  it('긴 일은 오늘 몫만 꺼내고, 남은 날이 모자라면 먼저 꺼낸다', () => {
    const s = world(['1/8까지 논문 10시간', '1/8까지 서류 제출'], T(D));
    const a = score(by(s, '논문'), T(D), 'cloud');
    const b = score(by(s, '서류'), T(D), 'cloud');
    expect(a.score + 20).toBeGreaterThan(b.score);
    expect(plan(s, T(D)).blocks.every((x) => x.min <= 70)).toBe(true);
  });
  it('아직 열리지 않은 일, 오늘 아닌 반복은 꺼내지 않는다', () => {
    const s = world(['모레 빨래', '매주 화요일마다 요가', '설거지'], T(D));
    expect(plan(s, T(D)).queue).toEqual([by(s, '설거지').id]);
  });
  it('직접 고른 시각을 지킨다', () => {
    const s = world(['매일 저녁 8시 약 먹기', '설거지'], T(D));
    const b = plan(s, T(D)).blocks.find((x) => x.id === by(s, '약').id)!;
    expect(b.start).toBe(T(D, '20:00'));
    expect(plan(s, T(D)).one?.id).toBe(by(s, '설거지').id);
  });
  it('자정을 넘겨 자는 사람의 밤도 오늘이다', () => {
    const s = world(['설거지'], T(D), { wake: 660, sleep: 180 });
    const p = plan(s, '2027-01-05T00:30');
    expect(p.date).toBe(D);
    expect(p.one).toBeTruthy();
  });
  it('빈 상태에서도 무너지지 않는다', () => {
    const p = plan(act.emptyState('Asia/Seoul'), T(D));
    expect(p.blocks).toEqual([]);
    expect(p.one).toBeUndefined();
  });
});

describe('시간 보정', () => {
  const run = (k: number, n: number) => {
    let s = world(['설거지'], T(D));
    for (let i = 0; i < n; i++) s = act.apply(s, [act.logEv(s, add(T(D), i), { type: 'done', id: 'x' + i, cat: 'home', est: 20, min: 20 * k })]);
    return s;
  };
  it('기록이 없으면 1.3배, 쌓이면 본인 값으로 간다', () => {
    expect(factor({})).toBeCloseTo(1.3);
    expect(factor(run(2, 30).days)).toBeGreaterThan(1.8);
    expect(factor(run(1, 30).days)).toBeLessThan(1.1);
    expect(real(30, 1.6)).toBe(50);
  });
  it('근거가 모자라면 통계를 말하지 않는다', () => {
    expect(insights(run(2, 3))).toEqual([]);
    expect(insights(run(2, 12)).map((x) => x.key)).toContain('time');
  });
});

describe('말 걸기', () => {
  const day = (s: State, from: string, to: string, on?: (k: string, s: State, t: LT) => State) => {
    const sent: Sent[] = [];
    const got: { at: string; key: string; title: string; type: string; level?: number }[] = [];
    for (let t = from; t <= to; t = add(t, 5))
      for (const n of tick(s, sent, t)) {
        sent.push({ key: n.key, at: t, type: n.type, id: n.id, level: n.level });
        got.push({ at: t.slice(11), key: n.key, title: n.title, type: n.type, level: n.level });
        if (on) s = on(n.key, s, t);
      }
    return got;
  };
  it('대답이 없으면 일이 작아지고, 세 번 뒤엔 그 일을 묻지 않는다', () => {
    let s = world(['설거지'], T(D), { budget: 12 });
    s = act.apply(s, [act.setSky(s, 'cloud', T(D, '08:10'))]);
    const g = day(s, T(D, '09:00'), T(D, '22:00')).filter((x) => x.type === 'start');
    expect(g.map((x) => x.level)).toEqual([0, 1, 2]);
    expect(g.map((x) => x.title)).toEqual(['설거지', '그럼 이만큼만: 컵 하나만 헹구기', '그 앞에 가서 서 있기']);
  });
  it('하루 상한을 지킨다', () => {
    const s = world(['설거지', '빨래', '공부', '운동', '장보기'], T(D), { budget: 4, care: { water: true, meal: true, wash: true, move: true } });
    expect(day(s, T(D, '08:00'), T(D, '23:59')).length).toBeLessThanOrEqual(4);
  });
  it('약속은 준비와 출발을 알려준다', () => {
    let s = world(['오늘 15시 치과'], T(D));
    s = act.apply(s, [act.edit(by(s, '치과'), { travel: 40 })]);
    const g = day(s, T(D, '12:00'), T(D, '15:30')).filter((x) => x.type === 'event');
    expect(g.map((x) => x.at)).toEqual(['13:50', '14:15']);
  });
  it('약은 먹었다고 하면 멈춘다', () => {
    const s = world([], T(D), { meds: [{ id: 'm1', name: '아침 약', time: '09:00' }] });
    expect(day(s, T(D, '08:30'), T(D, '11:00')).filter((x) => x.type === 'med').map((x) => x.at)).toEqual(['09:00', '09:15', '09:45']);
    const g = day(s, T(D, '08:30'), T(D, '11:00'), (k, st, t) => (k.endsWith(':0') && k.startsWith('med') ? act.apply(st, [act.care(st, t, '아침 약', 'm1')]) : st));
    expect(g.filter((x) => x.type === 'med')).toHaveLength(1);
  });
  it('자는 시간에는 조용하다', () => {
    const s = world(['설거지', '1/5까지 등록금 납부'], T(D));
    expect(day(s, '2027-01-04T00:30', '2027-01-04T07:55')).toEqual([]);
  });
  it('집중 중에는 집중 이야기만 한다', () => {
    let s = world(['설거지', '빨래'], T(D));
    s = act.apply(s, act.start(s, by(s, '설거지'), 'base', 20, T(D, '10:00')));
    const g = day(s, T(D, '10:00'), T(D, '13:10'));
    expect(new Set(g.map((x) => x.type))).toEqual(new Set(['focus']));
    expect(g.map((x) => x.at)).toEqual(['10:20', '11:30', '13:00']);
  });
  it('며칠 비우면 재촉 대신 안부 한 번', () => {
    let s = world(['설거지', '빨래'], T(D));
    s = act.apply(s, [act.seen(s, T(D))]);
    const g = ['2027-01-07', '2027-01-08', '2027-01-09'].flatMap((d) => day(s, T(d, '08:00'), T(d, '23:55')));
    expect(g.filter((x) => x.type === 'start' || x.type === 'brief')).toEqual([]);
    expect(g.filter((x) => x.type === 'away').length).toBeGreaterThanOrEqual(1);
  });
  it('미리보기', () => {
    const s = world(['설거지', '오늘 15시 회의'], T(D));
    const p = preview(s, [], T(D, '08:10'));
    expect(p.map((x) => x.type)).toEqual(expect.arrayContaining(['brief', 'event', 'start']));
    expect(p.every((x, i) => !i || p[i - 1].at <= x.at)).toBe(true);
  });
});

describe('동작', () => {
  it('못 한 일을 사용자가 옮기게 두지 않는다', () => {
    let s = world(['오늘 빨래', '1/4까지 등록금 납부', '오늘 15시 회의'], T(D));
    s = act.apply(s, act.sweep(s, T('2027-01-05', '09:00')));
    expect(by(s, '빨래')).toMatchObject({ due: '2027-01-05T23:59', moved: 1, status: 'open' });
    expect(by(s, '등록금')).toMatchObject({ due: '2027-01-04T23:59', status: 'open' });
    expect(by(s, '회의').status).toBe('done');
    expect(act.sweep(s, T('2027-01-05', '09:00'))).toEqual([]);
  });
  it('작은 크기로 끝내면 일은 남고 기록은 남는다', () => {
    let s = world(['설거지'], T(D));
    s = act.apply(s, act.finish(s, by(s, '설거지'), T(D), { size: 'tiny', whole: false, min: 2, est: 2 }));
    expect(by(s, '설거지').status).toBe('open');
    expect(s.days[D].ev[0]).toMatchObject({ type: 'part', size: 'tiny' });
  });
  it('반복 일정은 끝내도 다음 날 돌아온다', () => {
    let s = world(['매일 스트레칭'], T(D));
    s = act.apply(s, act.finish(s, by(s, '스트레칭'), T(D)));
    expect(plan(s, T(D, '11:00')).queue).toEqual([]);
    expect(plan(s, T('2027-01-05')).queue).toHaveLength(1);
  });
  it('돌아왔을 때 진짜 마감만 남긴다', () => {
    const s = world(['설거지', '빨래', '1/20까지 등록금 납부'], T(D));
    const c = act.comeback(s, T(D));
    expect(c.keep.map((t: Task) => t.title)).toEqual(['등록금 납부']);
    const s2 = act.apply(s, act.shelve(c.shelve, s, T(D)));
    expect(plan(s2, T(D)).queue).toHaveLength(1);
  });
  it('두 기기의 하루 기록을 합친다', () => {
    const s = world(['설거지'], T(D));
    const a = act.logEv(s, T(D, '10:00'), { type: 'done', id: 'a' });
    const b = act.logEv(s, T(D, '10:05'), { type: 'care', id: 'b' });
    const m = act.merge(a as Entity, b as Entity);
    expect(m.k === 'day' && m.ev.map((e) => e.id)).toEqual(['a', 'b']);
  });
  it('벽시계 계산', () => expect(diff('2027-01-04T23:50', '2027-01-05T00:10')).toBe(20));
});
