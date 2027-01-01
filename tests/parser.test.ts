import { describe, expect, it } from 'vitest';
import { parseDump, parseLine, splitDump, stem, tidyTitle } from '../src/lib/parser';

// 2026-09-16 수요일 오전 10:20
const now = new Date(2026, 8, 16, 10, 20).getTime();
const P = (s: string) => parseLine(s, now);

describe('약속', () => {
  const cases: [string, Partial<ReturnType<typeof P>>][] = [
    ['내일 3시 치과', { type: 'appt', title: '치과', date: '2026-09-17', time: '15:00', ambiguous: true, out: true }],
    ['모레 오후 2시 반 회의', { type: 'appt', title: '회의', date: '2026-09-18', time: '14:30', ambiguous: false }],
    ['금요일 저녁 7시에 친구 약속', { type: 'appt', title: '친구 약속', date: '2026-09-18', time: '19:00' }],
    ['다음 주 화요일 10시 면접', { type: 'appt', title: '면접', date: '2026-09-22', time: '10:00' }],
    ['담주 월 오전 11시 병원', { type: 'appt', title: '병원', date: '2026-09-21', time: '11:00' }],
    ['12/3 14:00 세미나', { type: 'appt', title: '세미나', date: '2026-12-03', time: '14:00', ambiguous: false }],
    ['10월 2일 오전 9시 건강검진', { type: 'appt', title: '건강검진', date: '2026-10-02', time: '09:00' }],
    ['30분 뒤에 엄마한테 전화', { type: 'appt', title: '엄마한테 전화', date: '2026-09-16', time: '10:50', out: false }],
    ['1시간 반 뒤 줌 회의', { type: 'appt', title: '줌 회의', time: '11:50', out: false }],
    ['세시 반에 미용실', { type: 'appt', title: '미용실', date: '2026-09-16', time: '15:30' }],
    ['9시에 스터디', { type: 'appt', title: '스터디', date: '2026-09-16', time: '21:00', ambiguous: true }],
    ['새벽 6시 공항 가야 함', { type: 'appt', title: '공항 가기', time: '06:00', date: '2026-09-17' }],
    ['수요일 오후 4시 상담', { type: 'appt', title: '상담', date: '2026-09-16', time: '16:00' }],
    ['오늘 밤 12시 배포', { type: 'appt', title: '배포', date: '2026-09-17', time: '00:00' }],
    ['정오에 점심 약속', { type: 'appt', title: '점심 약속', time: '12:00', date: '2026-09-16' }],
  ];
  for (const [s, want] of cases) it(s, () => expect(P(s)).toMatchObject(want));
});

describe('할 일', () => {
  const cases: [string, Partial<ReturnType<typeof P>>][] = [
    ['우유 사야함', { type: 'task', title: '우유 사기', kind: 'errand' }],
    ['엄마한테 전화해야 돼', { type: 'task', title: '엄마한테 전화하기', kind: 'people' }],
    ['금요일까지 보고서 제출', { type: 'task', title: '보고서 제출', date: '2026-09-18', deadline: true }],
    ['내일 오후 6시까지 과제 내야 함', { type: 'task', title: '과제 내기', date: '2026-09-17', time: '18:00', deadline: true }],
    ['방 치워야 되는데', { type: 'task', title: '방 치우기', kind: 'home' }],
    ['3일 뒤 택배 반품', { type: 'task', title: '택배 반품', date: '2026-09-19' }],
    ['25일 월세 보내기', { type: 'task', title: '월세 보내기', date: '2026-09-25' }],
    ['설거지', { type: 'task', title: '설거지', kind: 'home' }],
    ['공과금 내는 거 잊지 말기', { type: 'task', title: '공과금 내기' }],
    ['이번 주 안에 병원 예약', { type: 'task', date: '2026-09-20', title: '병원 예약' }],
  ];
  for (const [s, want] of cases) it(s, () => expect(P(s)).toMatchObject(want));
});

describe('되풀이', () => {
  const cases: [string, Partial<ReturnType<typeof P>>][] = [
    ['매일 아침 약 먹기', { type: 'rhythm', title: '약 먹기', anchor: 'morning', med: true, days: [0, 1, 2, 3, 4, 5, 6] }],
    ['매주 월요일 분리수거', { type: 'rhythm', title: '분리수거', days: [1] }],
    ['화목요일마다 운동', { type: 'rhythm', title: '운동', days: [2, 4] }],
    ['평일 오전 8시 비타민', { type: 'rhythm', title: '비타민', days: [1, 2, 3, 4, 5], anchor: 'time', time: '08:00' }],
    ['자기 전마다 스트레칭', { type: 'rhythm', title: '스트레칭', anchor: 'bed' }],
    ['매일 밤 9시 약', { type: 'rhythm', title: '약 먹기', time: '21:00', med: true }],
  ];
  for (const [s, want] of cases) it(s, () => expect(P(s)).toMatchObject(want));
});

describe('쏟아내기', () => {
  it('쉼표와 줄바꿈', () => expect(splitDump('내일 3시 치과, 우유 사야함\n- 엄마 전화')).toEqual(['내일 3시 치과', '우유 사야함', '엄마 전화']));
  it('음성처럼 이어진 말', () => {
    expect(splitDump('빨래하고 설거지하고 청소하기')).toEqual(['빨래하기', '설거지하기', '청소하기']);
    expect(splitDump('내일 치과 가야 되고 우유도 사야 해')).toEqual(['내일 치과 가야 해', '우유도 사야 해']);
    expect(splitDump('친구하고 저녁 약속')).toEqual(['친구하고 저녁 약속']);
  });
  it('날짜를 이어받는다', () => {
    const r = parseDump('내일 3시 치과, 5시 미용실', now);
    expect(r.map((x) => [x.title, x.date, x.time])).toEqual([['치과', '2026-09-17', '15:00'], ['미용실', '2026-09-17', '17:00']]);
  });
  it('금액의 쉼표는 나누지 않는다', () => expect(splitDump('월세 500,000원 보내기')).toHaveLength(1));
  it('새벽 1시는 아직 어제의 하루', () => {
    const late = new Date(2026, 8, 17, 1, 0).getTime();
    expect(parseLine('오늘 빨래', late).date).toBe('2026-09-16');
    expect(parseLine('내일 오후 3시 치과', late).date).toBe('2026-09-17');
  });
  it('빈 글과 이상한 글에도 죽지 않는다', () => {
    for (const s of ['', '   ', '!!!', '시', '24시 25분', '99/99', '월', '3시', 'a'.repeat(3000), '🙂🙂']) expect(() => parseDump(s, now)).not.toThrow();
  });
});

describe('동사 되돌리기', () => {
  const t: [string, string][] = [['가', '가'], ['사', '사'], ['와', '오'], ['봐', '보'], ['보내', '보내'], ['받아', '받'], ['먹어', '먹'], ['써', '쓰'], ['치워', '치우'],
    ['버려', '버리'], ['골라', '고르'], ['챙겨', '챙기'], ['바꿔', '바꾸'], ['해', '하'], ['불러', '부르'], ['줘', '주'], ['만들어', '만들']];
  for (const [a, b] of t) it(`${a}야 → ${b}기`, () => expect(stem(a)).toBe(b));
  it('문장', () => {
    expect(tidyTitle('케이크 만들어야 해')).toBe('케이크 만들기');
    expect(tidyTitle('음악 들어야 해')).toBe('음악 듣기');
    expect(tidyTitle('은행에 들러야 함')).toBe('은행에 들르기');
  });
});
