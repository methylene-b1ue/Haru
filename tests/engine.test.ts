import { describe, expect, it } from 'vitest';
import { factor, BASE } from '../src/lib/calibrate';
import { live, phase, plan } from '../src/lib/depart';
import { offers, pickToday, sizeFor, type World } from '../src/lib/engine';
import { cutsFor, guessKind, lookup } from '../src/lib/library';
import { MIN, atTime, clock, dayKey, josa, span } from '../src/lib/time';
import type { Appt, Lap, Task } from '../src/lib/types';

const at = (h: number, m = 0) => new Date(2026, 8, 16, h, m).getTime();
const task = (title: string, o: Partial<Task> = {}): Task => ({ id: title, title, ...cutsFor(title), status: 'bag', createdAt: at(8), ...o }) as Task;
const appt = (o: Partial<Appt> = {}): Appt => ({
  id: 'a', title: '치과', at: at(15), out: true, travelMin: 30, pocket: [], state: 'waiting',
  prep: [{ title: '씻기', min: 15 }, { title: '머리 말리기', min: 10, skippable: true }, { title: '옷 입기', min: 5 }], ...o,
});
const world = (o: Partial<World> = {}): World => ({
  now: at(10), today: '2026-09-16', dayStart: 4, wake: '09:00', bed: '01:00', tasks: [], rhythms: [], appts: [],
  day: { date: '2026-09-16', pieces: [] }, laps: [], energy: 2, snoozed: {}, ...o,
});
const laps = (r: number, k: Lap['kind'] = 'prep', c = 20): Lap[] => Array.from({ length: c }, () => ({ kind: k, guess: 10, actual: 10 * r, at: 0 }));

describe('시간', () => {
  it('새벽 2시는 아직 오늘', () => { expect(dayKey(new Date(2026, 8, 17, 2).getTime())).toBe('2026-09-16'); expect(dayKey(new Date(2026, 8, 17, 5).getTime())).toBe('2026-09-17'); });
  it('새벽 1시 취침은 다음 날 달력', () => expect(atTime('2026-09-16', '01:00')).toBe(new Date(2026, 8, 17, 1).getTime()));
  it('말', () => { expect(span(95 * MIN)).toBe('1시간 35분'); expect(clock(at(14, 5))).toBe('오후 2:05'); expect(josa('물', '을', '를')).toBe('물을'); expect(josa('치과', '을', '를')).toBe('치과를'); });
});

describe('시간 안경', () => {
  it('기록이 없으면 1.3배', () => expect(factor([])).toBe(BASE));
  it('기록이 쌓이면 내 속도로 간다', () => { const f = factor(laps(2)); expect(f).toBeGreaterThan(1.7); expect(f).toBeLessThan(2); });
  it('한 번의 이상한 기록에 휘둘리지 않는다', () => expect(factor([{ kind: 'home', guess: 1, actual: 500, at: 0 }])).toBeLessThan(1.8));
});

describe('거꾸로 세기', () => {
  it('준비 시작 시각', () => {
    const p = plan(appt(), []);
    expect(p.prepMin).toBe(20 + 13 + 7);
    expect(p.travelMin).toBe(33);
    expect(p.leaveAt).toBe(at(15) - 38 * MIN);
    expect(p.prepAt).toBe(at(15) - 78 * MIN);
  });
  it('모자라면 건너뛸 것을 알려준다', () => {
    const l = live(appt(), [], at(13, 58));
    expect(l.slackMin).toBeLessThan(0);
    expect(l.drop.map((d) => d.title)).toEqual(['머리 말리기']);
    expect(l.lateMin).toBe(0);
  });
  it('다 건너뛰어도 늦으면 얼마나 늦는지', () => expect(live(appt(), [], at(14, 20)).lateMin).toBeGreaterThan(10));
  it('단계', () => {
    expect(phase(appt(), [], at(9))).toBe('far');
    expect(phase(appt(), [], at(13))).toBe('soon');
    expect(phase(appt(), [], at(13, 40))).toBe('prep');
    expect(phase(appt(), [], at(15, 30))).toBe('past');
  });
});

describe('지금 하나', () => {
  it('약이 제일 먼저', () => {
    const c = cutsFor('약 먹기');
    const w = world({ rhythms: [{ id: 'm', title: '약 먹기', ...c, anchor: 'morning', days: [0, 1, 2, 3, 4, 5, 6], med: true }], tasks: [task('보고서', { status: 'today', day: '2026-09-16' })] });
    expect(offers(w)[0].key).toBe('rhythm:m');
  });
  it('한 번 먹은 약은 다시 꺼내지 않는다', () => {
    const c = cutsFor('약 먹기');
    const w = world({ rhythms: [{ id: 'm', title: '약 먹기', ...c, anchor: 'morning', days: [3], med: true }], day: { date: '2026-09-16', pieces: [{ id: 'x', title: '약 먹기', kind: 'body', min: 1, at: at(9), size: 'l', src: 'm' }] } });
    expect(offers(w).some((o) => o.key === 'rhythm:m')).toBe(false);
  });
  it('바닥인 날은 한 땀부터', () => expect(offers(world({ energy: 0, tasks: [task('설거지', { status: 'today', day: '2026-09-16' })] })).find((o) => o.key === 'task:설거지')!.size).toBe('s'));
  it('약속 전 빈 시간에 들어가는 크기로 준다', () => { const { kind, cuts } = cutsFor('설거지'); expect(sizeFor(3, kind, cuts, 10, 1.3)).toBe('m'); expect(sizeFor(3, kind, cuts, 3, 1.3)).toBe('s'); });
  it('“다른 거”는 한동안 안 나온다', () => expect(offers(world({ snoozed: { 'basic:water': at(11) } })).some((o) => o.key === 'basic:water')).toBe(false));
  it('언제나 하나는 있다', () => expect(offers(world({ now: new Date(2026, 8, 17, 3).getTime(), snoozed: {} })).length).toBeGreaterThan(0));
  it('이유가 항상 있다', () => offers(world({ tasks: [task('빨래', { due: '2026-09-17' })] })).forEach((o) => expect(o.why.length).toBeGreaterThan(3)));
  it('기운만큼만 꺼낸다', () => {
    const ts = ['빨래', '메일 답장', '병원 예약', '책상 정리', '장보기'].map((t) => task(t));
    expect(pickToday(ts, 0, '2026-09-16')).toHaveLength(1);
    expect(pickToday(ts, 3, '2026-09-16')).toHaveLength(4);
  });
  it('마감이 가까운 것 먼저', () => expect(pickToday([task('청소'), task('서류', { due: '2026-09-16' })], 0, '2026-09-16')[0].title).toBe('서류'));
});

describe('할 일 지식', () => {
  const t: [string, string, string][] = [['설거지', 'dishes', 'home'], ['치과 예약하기', 'book-clinic', 'errand'], ['약 먹기', 'med', 'body'], ['아침 먹기', 'eat', 'body'], ['엄마한테 전화하기', 'call', 'people'],
    ['이메일 답장', 'email', 'work'], ['우유 사기', 'groceries', 'errand'], ['빨래 개기', 'laundry-fold', 'home'], ['월세 보내기', 'bill', 'errand'], ['물 한 잔 마시기', 'water', 'body'], ['헬스장 가기', 'exercise', 'move']];
  for (const [s, id, kind] of t) it(s, () => { expect(lookup(s)?.id).toBe(id); expect(guessKind(s)).toBe(kind); });
  it('모르는 일도 세 크기로', () => { const c = cutsFor('드론 등록증 받기').cuts; expect(c.s.min).toBeLessThanOrEqual(2); expect(c.l.title).toBe('드론 등록증 받기'); });
  it('대형마트는 형이 아니다', () => expect(guessKind('대형마트 가기')).toBe('errand'));
  it('한 땀은 언제나 2분 안', () => { for (const s of ['샤워', '청소', '세금', '이력서', '운동', '장보기', '보고서']) expect(cutsFor(s).cuts.s.min).toBeLessThanOrEqual(2); });
});
