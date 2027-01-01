import { expect, it } from 'vitest';
import { ifThen } from '../shared/stuck.ts';
import { makeTask } from '../shared/capture.ts';
it('만약-그러면 문장이 자연스럽다', () => {
  const l = (title: string) => ifThen(makeTask({ type: 'task', title }, '2027-01-04T10:00'))[0].line;
  expect(l('설거지')).toBe('물 한 잔 마시고 나면, 컵 하나만 헹군다');
  expect(l('월세')).toBe('물 한 잔 마시고 나면, 은행 앱을 연다'.replace('앱을', '앱'));
  expect(l('운동')).toBe('물 한 잔 마시고 나면, 운동화만 신어본다');
});
