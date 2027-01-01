import { expect, it } from 'vitest';
import * as act from '../shared/act.ts';
import { makeTask, understand } from '../shared/capture.ts';
import type { State, Task } from '../shared/types.ts';
import { sceneOf, sayScene } from '../shared/scene.ts';
import { housekeeping, perform } from '../shared/remote.ts';
import { readIcs } from '../shared/ics.ts';
import { cleanFindings, cleanItems } from '../shared/prompts.ts';

const now = '2027-01-04T10:00';
const t = (s: string): Task => makeTask(understand(s, now)[0] as never, now);
const base = (...ts: Task[]): State => ({ ...act.apply(act.emptyState('Asia/Seoul'), ts), me: { ...act.newProfile('Asia/Seoul'), onboarded: '2027-01-01T09:00' } });

it('되돌리면 원래대로 돌아오고, 다른 기기와 합쳐도 되살아나지 않는다', () => {
  const x = t('빨래하기');
  const a = base(x);
  const es = act.finish(a, x, now, { min: 12, est: 10 });
  const b = act.apply(a, es);
  expect(b.tasks[0].status).toBe('done');
  expect(b.days['2027-01-04'].ev).toHaveLength(1);
  const c = act.apply(b, act.undo(a, es));
  expect(c.tasks[0].status).toBe('open');
  expect(c.days['2027-01-04'].ev).toHaveLength(0);
  // 끝냈다는 기록만 알고 있던 기기가 늦게 합쳐도 그대로
  expect(act.apply(c, [b.days['2027-01-04']]).days['2027-01-04'].ev).toHaveLength(0);
  // 같은 분에 다시 끝내도 기록은 남는다
  expect(act.apply(c, act.finish(c, c.tasks[0], now)).days['2027-01-04'].ev).toHaveLength(1);
  // 새로 만든 것을 되돌리면 지워진다
  const y = t('장보기');
  expect(act.apply(act.apply(a, [y]), act.undo(a, [y])).tasks.find((z) => z.id === y.id)?.del).toBe(1);
});

it('못 한 일은 밤에 조용히 옮기고, 진짜 마감은 건드리지 않는다', () => {
  const a = { ...t('오늘 빨래하기'), due: '2027-01-04T23:59' };
  const b = { ...t('국가장학금 신청'), due: '2027-01-04T18:00', hard: true };
  const s = act.apply(base(a, b), housekeeping(base(a, b), '2027-01-05T09:00'));
  expect(s.tasks.find((x) => x.id === a.id)).toMatchObject({ due: '2027-01-05T23:59', moved: 1, status: 'open' });
  expect(s.tasks.find((x) => x.id === b.id)?.due).toBe('2027-01-04T18:00');
});

it('오래 비웠다 돌아오면 진짜 마감만 남는다', () => {
  const a = t('방 청소하기');
  const b = { ...t('국가장학금 신청'), due: '2027-01-07T18:00', hard: true };
  const c = act.comeback(base(a, b), now);
  expect([c.keep.map((x) => x.id), c.shelve.map((x) => x.id)]).toEqual([[b.id], [a.id]]);
});

it('모르는 알림 버튼과 사라진 일은 무시한다', () => {
  expect(perform(base(), 'start', 'zzz', now)).toEqual([]);
  expect(perform(base(), 'nope', undefined, now)).toEqual([]);
});

it('한 일이 그림이 되고, 그림은 말로도 읽힌다', () => {
  const s = act.apply(base(t('빨래하기')), act.finish(base(), t('빨래하기'), now));
  const sc = sceneOf('2027-01-04', act.apply(s, [act.setSky(s, 'rain', now)]).days['2027-01-04']);
  expect(sc.things.map((x) => x.k)).toEqual(['house']);
  expect(sayScene(sc)).toMatch(/^눈 오는 .*불 켜진 집 1채$/);
  expect(sceneOf('2027-01-04', undefined)).toEqual(sceneOf('2027-01-04', undefined));
});

it('캘린더: 시간대, 반복, 취소, 종일', () => {
  const ev = (x: string) => `BEGIN:VEVENT\n${x}\nEND:VEVENT\n`;
  const r = readIcs(
    'BEGIN:VCALENDAR\n' + ev('UID:1\nDTSTART:20270104T060000Z\nDTEND:20270104T063000Z\nSUMMARY:영국 회의') + ev('UID:2\nDTSTART;VALUE=DATE:20270105\nSUMMARY:종일') + ev('UID:3\nDTSTART:20270105T090000\nSTATUS:CANCELLED\nSUMMARY:취소') +
      ev('UID:4\nDTSTART;TZID=America/New_York:20270105T090000\nDURATION:PT1H\nSUMMARY:뉴욕') + ev('UID:5\nDTSTART:20270104T080000\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:매일') + 'END:VCALENDAR',
    'Asia/Seoul', now,
  );
  expect(r.map((e) => [e.title, e.at, e.min])).toEqual([['영국 회의', '2027-01-04T15:00', 30], ['매일', '2027-01-05T08:00', 60], ['뉴욕', '2027-01-05T23:00', 60], ['매일', '2027-01-06T08:00', 60]]);
});

it('AI 답은 거른 뒤에만 쓴다', () => {
  expect(cleanItems({ items: [{ type: 'rm', text: 'x' }, { type: 'task', title: '', text: '' }, { type: 'task', title: '치과', at: '2020-01-01T10:00' }, { type: 'memo', text: '여권은 서랍' }] }, now)).toEqual([expect.objectContaining({ type: 'task', title: '치과', at: undefined }), { type: 'memo', text: '여권은 서랍' }]);
  expect(cleanItems('?', now)).toEqual([]);
  expect(cleanFindings({ findings: [{ title: 'a', due: '2027-13-45', url: 'javascript:1' }] }, now, 'x')[0]).toMatchObject({ due: undefined, url: undefined, hard: undefined });
});
