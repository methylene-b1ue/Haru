import { describe, expect, it } from 'vitest';
import { breakdown, josa, known, shrink } from '../shared/breakdown.ts';
import { isCrisis, makeTask, understand } from '../shared/capture.ts';
import { civicDue, civicFinding, civicFor, civicSearch } from '../shared/civic.ts';
import type { Profile } from '../shared/types.ts';

const now = '2027-01-01T14:00';
const me = (x: Partial<Profile>): Profile => ({ k: 'me', id: 'me', u: 0, name: '', tz: 'Asia/Seoul', wake: 480, sleep: 1440, roles: [], hard: [], words: [], meds: [], care: { water: false, meal: false, wash: false, move: false }, budget: 6, nudges: true, tone: 'warm', civicSeen: [], sound: true, theme: 'auto', ...x });

describe('말 알아듣기', () => {
  it('종류를 가른다', () => {
    const kind = (s: string) => understand(s, now).map((x) => x.type);
    expect(kind('여권은 책상 두번째 서랍에 뒀어')).toEqual(['memo']);
    expect(kind('에어팟 사고 싶다')).toEqual(['park']);
    expect(kind('청년월세 신청 언제야?')).toEqual(['ask']);
    expect(kind('국가장학금 언제까지야?')).toEqual(['ask']);
    expect(kind('설거지\n국가장학금 언제까지야\n여권 갱신 비용 얼마?')).toEqual(['task', 'ask', 'ask']);
    expect(kind('너무 힘들다')).toEqual(['feel']);
    expect(kind('https://cse.snu.ac.kr/ko/community/notice 여기 장학금 지켜봐줘')).toEqual(['link']);
    expect(kind('와이파이 비번 haru1234')).toEqual(['memo']);
    expect(kind('내일 3시 치과, 설거지')).toEqual(['task', 'task']);
    expect(kind('1/7까지 국가장학금 신청')).toEqual(['task']);
  });
  it('위급 신호를 놓치지 않고, 흔한 과장 표현은 거른다', () => {
    for (const s of ['죽고 싶다', '그냥 사라지고 싶어', '더 살기 싫어', '자해했어']) expect(isCrisis(s)).toBe(true);
    for (const s of ['배고파 죽겠다', '과제 빨리 끝내고 싶다', '웃겨 죽는줄', '치과 가기 싫다']) expect(isCrisis(s)).toBe(false);
  });
  it('날짜만 있는 일은 그날 전에 꺼내지 않는다', () => {
    const [x] = understand('모레 빨래', now);
    const t = makeTask(x as never, now);
    expect(t).toMatchObject({ title: '빨래', cat: 'home', due: '2027-01-03T23:59', notBefore: '2027-01-03T00:00' });
  });
  it('놓치면 잃는 마감을 안다', () => {
    const [x] = understand('1/7 18시까지 국가장학금 신청', now);
    expect(makeTask(x as never, now)).toMatchObject({ hard: true, due: '2027-01-07T18:00' });
  });
});

describe('쪼개기', () => {
  it('어떤 일이든 첫 동작은 2분 이하다', () => {
    for (const s of ['설거지', '교수님 메일 보내기', '졸업 논문', '샤워', '알 수 없는 일', '국가장학금 신청', '환불']) {
      const b = breakdown(s);
      expect(b.tiny.min).toBeLessThanOrEqual(2);
      expect(b.steps.length).toBeGreaterThanOrEqual(2);
      expect(b.steps.reduce((a, x) => a + x.min, 0)).toBe(b.min);
    }
  });
  it('말해준 시간에 맞춰 단계가 늘어난다', () => {
    const b = breakdown('공부', 90);
    expect(b.min).toBe(90);
    expect(b.steps.reduce((a, x) => a + x.min, 0)).toBe(90);
  });
  it('조사를 맞춘다', () => {
    expect(josa('보고서', '을', '를')).toBe('보고서를');
    expect(josa('짐', '을', '를')).toBe('짐을');
  });
  it('알림이 작아질수록 동작도 작아진다', () => {
    const t = makeTask({ type: 'task', title: '설거지' }, now);
    expect([0, 1, 2].map((l) => shrink(t, l).t)).toEqual(['따뜻한 물 틀기', '컵 하나만 헹구기', '그 앞에 가서 서 있기']);
  });
  it('모르는 일도 안다고 하지 않는다', () => expect(known('플럭스 캐퍼시터 조립')).toBe(false));
});

describe('행정 일정', () => {
  it('2027년 1월 1일 대학생: 국가장학금 1차가 맨 앞', () => {
    const h = civicDue(me({ roles: ['student'], birthYear: 2003 }), now);
    expect(h[0]).toMatchObject({ key: 'scholar-s1-1:2027', end: '2027-01-07T18:00', guess: false, hard: true });
    expect(h.map((x) => x.key)).toContain('checkup:2027');
  });
  it('해당 없는 사람에게는 보이지 않는다', () => {
    const keys = civicFor(me({ roles: ['worker'], birthYear: 1990 }), now).map((x) => x.key.split(':')[0]);
    expect(keys).not.toContain('scholar-s1-1');
    expect(keys).toContain('yearend');
    expect(keys).not.toContain('car-year');
    expect(civicFor(me({ birthYear: 1990 }), now).find((x) => x.key.startsWith('checkup'))?.key).toBe('checkup:2028');
  });
  it('마감이 일요일이면 다음 영업일로 민다', () => {
    expect(civicFor(me({ roles: ['car'] }), now).find((x) => x.key === 'car-year:2027')?.end).toBe('2027-02-01T23:59');
  });
  it('추정 일정은 추정이라고 말한다', () => {
    const h = civicFor(me({ roles: ['renter'] }), now).find((x) => x.key.startsWith('youth-rent'))!;
    expect(civicFinding(h, now).guess).toBe(true);
  });
  it('질문에 답한다', () => {
    expect(civicSearch('자동차세 언제야', now).map((x) => x.key)).toContain('car-year:2027');
    expect(civicSearch('오늘 날씨', now)).toEqual([]);
  });
});
