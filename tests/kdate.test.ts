import { describe, expect, it } from 'vitest';
import { extractSpans, parse, split, tidy } from '../shared/kdate.ts';
import { clock, lifeDay, nowIn, epochIn, rollOver, span, when } from '../shared/time.ts';

// 2027-01-01은 금요일
const now = '2027-01-01T14:00';
const p = (s: string) => parse(s, now);

describe('한국어 일정 해석', () => {
  it.each([
    ['내일 오후 3시 치과', { title: '치과', at: '2027-01-02T15:00' }],
    ['내일 3시에 치과', { title: '치과', at: '2027-01-02T15:00' }],
    ['1/7 18시까지 국가장학금 신청', { title: '국가장학금 신청', due: '2027-01-07T18:00' }],
    ['다음주 화요일까지 보고서 써야돼', { title: '보고서 쓰기', due: '2027-01-05T23:59' }],
    ['다음 주 화요일 저녁 7시 민지랑 밥', { title: '민지랑 밥', at: '2027-01-05T19:00' }],
    ['월요일 10시 30분 회의', { title: '회의', at: '2027-01-04T10:30' }],
    ['모레 빨래', { title: '빨래', on: '2027-01-03' }],
    ['2027. 1. 14. 오전 9시 반 수강신청', { title: '수강신청', at: '2027-01-14T09:30' }],
    ['3일 뒤 택배 보내야 함', { title: '택배 보내기', on: '2027-01-04' }],
    ['일주일 안에 여권 사진 찍기', { title: '여권 사진 찍기', due: '2027-01-08T23:59' }],
    ['30분 뒤에 약 먹기', { title: '약 먹기', at: '2027-01-01T14:30' }],
    ['20일까지 월세 입금', { title: '월세 입금', due: '2027-01-20T23:59' }],
    ['설거지', { title: '설거지' }],
    ['운동 30분', { title: '운동', min: 30 }],
    ['한 시간 반 동안 공부', { title: '공부', min: 90 }],
    ['두시 반에 미용실', { title: '미용실', at: '2027-01-01T14:30' }],
    ['아침 7시 기상', { title: '기상', at: '2027-01-02T07:00' }],
    ['이번 주말에 방 청소', { title: '방 청소', on: '2027-01-02' }],
    ['월말까지 이력서', { title: '이력서', due: '2027-01-31T23:59' }],
    ['13:20 기차', { title: '기차', at: '2027-01-02T13:20' }],
  ])('%s', (s, want) => {
    expect(p(s)).toEqual(want);
  });

  it('반복', () => {
    expect(p('매일 아침 9시 약 먹기')).toEqual({ title: '약 먹기', rep: {}, repAt: 540 });
    expect(p('매주 화 목 저녁 8시 요가')).toEqual({ title: '요가', rep: { days: [2, 4] }, repAt: 1200 });
    expect(p('매월 25일 카드값 확인')).toEqual({ title: '카드값 확인', rep: { dom: 25 } });
    expect(p('월수금마다 운동 40분')).toEqual({ title: '운동', rep: { days: [1, 3, 5] }, min: 40 });
  });

  it('날짜가 아닌 숫자를 날짜로 읽지 않는다', () => {
    expect(p('우유 1.5리터 사기').on).toBeUndefined();
    expect(p('토익 단어 30개').on).toBeUndefined();
    expect(p('일본 여행 알아보기').on).toBeUndefined();
    expect(p('일기 쓰기').title).toBe('일기 쓰기');
    expect(p('수학 과제').on).toBeUndefined();
    expect(p('금연 상담 전화').on).toBeUndefined();
  });

  it('연말에는 해를 넘긴다', () => {
    expect(parse('1/3까지 과제', '2026-12-30T10:00').due).toBe('2027-01-03T23:59');
    expect(parse('12월 31일 마감 연차', '2026-12-30T10:00').due).toBe('2026-12-31T23:59');
  });
});

describe('쏟아낸 말 나누기', () => {
  it('해야 되고/하고로 잇는 말을 나눈다', () => {
    const xs = split('빨래 해야되고 교수님한테 메일 보내야 하고 내일 3시 치과 있고 카드값도 내야 돼').map((x) => p(x).title);
    expect(xs).toEqual(['빨래', '교수님한테 메일 보내기', '치과', '카드값도 내기']);
  });
  it('줄바꿈, 쉼표, 번호 목록', () => {
    expect(split('1. 장보기\n2. 이메일 답장, 방 청소').map((x) => tidy(x))).toEqual(['장보기', '이메일 답장', '방 청소']);
  });
  it('활용형을 되돌린다', () => {
    expect(tidy('책 반납해야 함')).toBe('책 반납');
    expect(tidy('짐 옮겨야 돼')).toBe('짐 옮기기');
    expect(tidy('영화 봐야지')).toBe('영화 보기');
    expect(tidy('방 치워야 하는데')).toBe('방 치우기');
    expect(tidy('서류 받아야 해')).toBe('서류 받기');
  });
});

describe('공지문에서 기간 찾기', () => {
  it('실제 학교 공지 제목 형식', () => {
    const [a] = extractSpans('[수강신청] 2027학년도 1학기 수강신청 안내(2027. 1. 14.(목) 9:30~1. 19.(화) 18:00)', now);
    expect(a).toMatchObject({ start: '2027-01-14T09:30', end: '2027-01-19T18:00' });
    expect(extractSpans('27-1학기 국가장학금 1차 신청 안내(학부생) (~1/7 18:00)', now)[0].end).toBe('2027-01-07T18:00');
    expect(extractSpans('2027학년도 재단법인 용운장학재단 40기 장학생 추천(~1.4)', now)[0].end).toBe('2027-01-04T23:59');
  });
  it('본문: 작성일은 무시하고 신청 기간을 고른다', () => {
    const t = '작성일 2026.11.22 조회 300\n가. 신청기간 : 2026. 11. 24.(화) 9시 ~ 2027. 1. 7.(목) 18시\n나. 서류제출 및 가구원 동의 : ’27.1.14.(목) 18:00까지\n문의 1599-2000';
    const r = extractSpans(t, now);
    expect(r[0]).toMatchObject({ start: '2026-11-24T09:00', end: '2027-01-07T18:00' });
    expect(r.map((x) => x.end)).toContain('2027-01-14T18:00');
    expect(r).toHaveLength(2);
  });
  it('끝이 잘린 기간은 마감으로 읽지 않는다', () => {
    expect(extractSpans('소속지역 변경 공지(신청: 2027. 1. 1.~1.', now)).toEqual([]);
  });
  it('같은 달 줄임 표기와 지난 기간', () => {
    expect(extractSpans('접수 1월 11일~15일', now)[0]).toMatchObject({ start: '2027-01-11T00:00', end: '2027-01-15T23:59' });
    expect(extractSpans('신청기간 2026.10.1 ~ 2026.10.8', now)).toEqual([]);
  });
});

describe('시간', () => {
  it('새벽은 아직 어제', () => {
    expect(lifeDay('2027-01-02T01:30', { wake: 540, sleep: 60 })).toBe('2027-01-01');
    expect(lifeDay('2027-01-02T07:00', { wake: 540, sleep: 1380 })).toBe('2027-01-02');
  });
  it('표기', () => {
    expect(clock('2027-01-01T15:30')).toBe('오후 3시 30분');
    expect(span(95)).toBe('1시간 35분');
    expect(when('2027-01-05T19:00', now)).toBe('다음 주 화요일 저녁 7시');
    expect(when('2027-01-07T23:59', now)).toBe('다음 주 목요일');
  });
  it('시간대 변환은 왕복된다', () => {
    const ms = Date.UTC(2027, 0, 1, 5, 0);
    expect(nowIn('Asia/Seoul', ms)).toBe('2027-01-01T14:00');
    expect(epochIn('Asia/Seoul', '2027-01-01T14:00')).toBe(ms);
    expect(epochIn('America/New_York', nowIn('America/New_York', ms))).toBe(ms);
  });
  it('기한이 쉬는 날이면 다음 영업일', () => {
    expect(rollOver('2027-01-31')).toBe('2027-02-01');
    expect(rollOver('2027-02-06')).toBe('2027-02-10');
    expect(rollOver('2027-05-31')).toBe('2027-05-31');
  });
});
