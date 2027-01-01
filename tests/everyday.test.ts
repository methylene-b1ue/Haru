import { expect, it } from 'vitest';
import { understand } from '../shared/capture.ts';
import { repeatsOn } from '../shared/plan.ts';
import { makeTask } from '../shared/capture.ts';

const now = '2027-03-10T14:20'; // 수요일
const one = (t: string) => understand(t, now)[0] as Record<string, any>;
it.each([
  ['오늘 밤 11시까지 리포트', '리포트', 'due', '2027-03-10T23:00'],
  ['금요일 오후까지 보고서', '보고서', 'due', '2027-03-12T18:00'],
  ['2주 안에 환불', '환불', 'due', '2027-03-24T23:59'],
  ['D-3 공모전', '공모전', 'due', '2027-03-13T23:59'],
  ['오후 3시에서 5시까지 세미나', '세미나', 'at', '2027-03-10T15:00'],
  ['3월 20일(토) 10:00~12:00 토익 시험', '토익 시험', 'at', '2027-03-20T10:00'],
  ['11시~1시 미팅', '미팅', 'at', '2027-03-11T11:00'],
  ['10시에 자기', '자기', 'at', '2027-03-10T22:00'],
  ['돌아오는 금요일 회식', '회식', 'on', '2027-03-12'],
  ['금요일 말고 토요일에 영화', '영화', 'on', '2027-03-13'],
  ['점심 먹고 은행', '은행', 'on', '2027-03-10'],
  ['교수님 메일 답장 (급함)', '교수님 메일 답장', 'on', '2027-03-10'],
])('%s', (t, title, k, v) => expect([one(t).title, one(t)[k]]).toEqual([title, v]));
it('끝나는 시각을 말하면 길이로 안다', () => expect(one('오후 3시에서 5시까지 세미나').min).toBe(120));
it('밀렸다는 말과 군말은 이름에 남기지 않는다', () => {
  expect(one('지난주에 못 한 과제').title).toBe('과제');
  expect(one('아 맞다 여권 갱신해야 하는데').title).toBe('여권 갱신');
});
it('알아봐 달라는 말과 몸의 말은 할 일이 아니다', () => {
  expect(one('청년 월세 지원 알아봐줘').type).toBe('ask');
  expect(one('배고프다').type).toBe('feel');
  expect(one('머리 아파').type).toBe('feel');
});
it('아는 일 둘을 이어 말하면 나누고, 사람 이름은 나누지 않는다', () => {
  expect(understand('내일 빨래랑 설거지', now).map((x) => 'title' in x && [x.title, x.on])).toEqual([['빨래', '2027-03-11'], ['설거지', '2027-03-11']]);
  expect(understand('엄마랑 저녁 약속', now)).toHaveLength(1);
});
it('격주는 한 주씩 건너뛴다', () => {
  const t = makeTask(one('격주 목요일 회의') as never, now);
  expect(['2027-03-11', '2027-03-18', '2027-03-25', '2027-04-01', '2027-04-08'].map((d) => repeatsOn(t, d))).toEqual([true, false, true, false, true]);
});
it('아침마다는 매일 그 시각이다', () => expect([one('아침마다 스트레칭').rep, one('아침마다 스트레칭').repAt]).toEqual([{}, 480]));
