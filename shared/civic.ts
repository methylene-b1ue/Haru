import type { Cat, Day, Finding, LT, Profile, Role } from './types.ts';
import { addDays, at, dayOf, diff, rollOver } from './time.ts';

/**
 * 한국에서 살면 돌아오는 행정 일정.
 * 정해진 날짜(법정 기한)와 '예년 기준' 추정을 구분하고, 추정은 반드시 그렇게 표시한다.
 * 2026-12 ~ 2027-01 공식 안내로 확인했다. 출처는 각 항목의 url.
 */
interface Civic {
  key: string;
  title: string;
  /** 해당하는 사람. 비면 모두 */
  who: Role[];
  cat: Cat;
  why: string;
  /** 해당 연도의 [시작, 끝] */
  on: (y: number) => [Day, Day, string?] | null;
  /** 해마다 공고로 정해지는 일정이면 추정 */
  guess?: boolean;
  hard?: boolean;
  /** 며칠 전부터 보여줄지 */
  lead: number;
  steps: string;
  docs?: string[];
  url: string;
  from: string;
  only?: (me: Profile, y: number) => boolean;
}

const c = (m: number, d: number) => (y: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const win = (m1: number, d1: number, m2: number, d2: number) => (y: number): [Day, Day] => [c(m1, d1)(y), rollOver(c(m2, d2)(y))];

export const CIVIC: Civic[] = [
  {
    key: 'scholar-s1-1', title: '국가장학금 1학기 1차 신청', who: ['student'], cat: 'money', hard: true, lead: 45,
    why: '재학생은 1차 신청이 원칙이에요. 놓치면 구제 신청은 재학 중 두 번뿐이에요.',
    on: (y) => (y === 2027 ? ['2026-11-24', '2027-01-07', '18:00'] : null),
    steps: '인증서 준비하기:3|한국장학재단 로그인:3|신청서 쓰기:12|신청 완료 화면 캡처:1',
    docs: ['공동·금융·간편인증 중 하나', '본인 계좌번호', '부모님(배우자) 정보'],
    url: 'https://www.kosaf.go.kr', from: '한국장학재단',
  },
  {
    key: 'scholar-s1-doc', title: '국가장학금 서류 제출·가구원 동의', who: ['student'], cat: 'admin', hard: true, lead: 45,
    why: '신청만 하고 가구원 동의를 빠뜨리면 심사가 멈춰요.',
    on: (y) => (y === 2027 ? ['2026-11-24', '2027-01-14', '18:00'] : null),
    steps: '가구원에게 동의 부탁 보내기:2|동의 현황 확인:2|요청 서류 올리기:6',
    url: 'https://www.kosaf.go.kr', from: '한국장학재단',
  },
  {
    key: 'scholar-s1-2', title: '국가장학금 1학기 2차 신청', who: ['student'], cat: 'money', guess: true, lead: 30,
    why: '신입생·편입생·복학생이나 1차를 놓친 경우예요.',
    on: (y) => [`${y}-02-01`, `${y}-03-15`],
    steps: '정확한 기간 확인:2|한국장학재단 로그인:3|신청서 쓰기:12|가구원 동의 확인:4',
    url: 'https://www.kosaf.go.kr', from: '한국장학재단 (예년 기준)',
  },
  {
    key: 'scholar-s2-1', title: '국가장학금 2학기 1차 신청', who: ['student'], cat: 'money', guess: true, hard: true, lead: 30,
    why: '재학생은 1차 신청이 원칙이에요.',
    on: (y) => [`${y}-05-20`, `${y}-06-20`],
    steps: '정확한 기간 확인:2|한국장학재단 로그인:3|신청서 쓰기:12|가구원 동의 확인:4',
    url: 'https://www.kosaf.go.kr', from: '한국장학재단 (예년 기준)',
  },
  {
    key: 'yearend', title: '연말정산 자료 확인하고 회사에 내기', who: ['worker'], cat: 'money', guess: true, hard: true, lead: 21,
    why: '간소화 자료는 보통 1월 15일쯤 열려요. 회사 제출 마감은 회사마다 달라요.',
    on: (y) => [`${y}-01-15`, `${y}-01-31`],
    steps: '회사 제출 마감일 물어보기:2|홈택스 간소화 자료 열기:4|빠진 영수증 확인:8|내려받아 제출:5',
    docs: ['간편인증', '월세 계약서·이체 내역(해당하면)', '안경·교복 영수증(해당하면)'],
    url: 'https://www.hometax.go.kr', from: '국세청 (예년 기준)',
  },
  {
    key: 'car-year', title: '자동차세 한 번에 내고 할인받기', who: ['car'], cat: 'money', lead: 20,
    why: '1월에 한 해 치를 미리 내면 깎아줘요. 할인율은 해마다 달라요.',
    on: win(1, 16, 1, 31), steps: '위택스나 이택스 열기:2|연납 신청 누르기:3|내기:3|영수증 캡처:1',
    url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'vat-1', title: '부가가치세 확정신고', who: ['freelance'], cat: 'money', hard: true, lead: 24,
    why: '사업자등록이 있으면 1월 25일까지 신고하고 내야 해요.',
    on: win(1, 1, 1, 25), steps: '지난 6개월 매출 확인:5|홈택스 신고서 열기:3|자료 불러와 확인:12|신고하고 납부:5',
    url: 'https://www.hometax.go.kr', from: '국세청',
  },
  {
    key: 'vat-2', title: '부가가치세 확정신고', who: ['freelance'], cat: 'money', hard: true, lead: 24,
    why: '상반기 매출을 7월 25일까지 신고하고 내야 해요.',
    on: win(7, 1, 7, 25), steps: '상반기 매출 확인:5|홈택스 신고서 열기:3|자료 불러와 확인:12|신고하고 납부:5',
    url: 'https://www.hometax.go.kr', from: '국세청',
  },
  {
    key: 'eitc-half-1', title: '근로장려금 반기 신청 (하반기분)', who: ['worker'], cat: 'money', lead: 14,
    why: '근로소득만 있고 소득이 기준보다 적으면 받을 수 있어요.',
    on: win(3, 1, 3, 15), steps: '안내문이나 대상 여부 확인:3|홈택스에서 신청:5|계좌 확인:1',
    url: 'https://www.hometax.go.kr', from: '국세청',
  },
  {
    key: 'income', title: '종합소득세 신고', who: ['freelance'], cat: 'money', hard: true, lead: 30,
    why: '3.3% 떼고 받은 돈이 있으면 대개 돌려받아요. 안 하면 가산세가 붙어요.',
    on: win(5, 1, 5, 31), steps: '홈택스 안내 유형 확인:3|모두채움이면 그대로 확인:5|경비 영수증 모으기:15|신고하고 지방세도 함께:8',
    docs: ['간편인증', '환급받을 계좌'],
    url: 'https://www.hometax.go.kr', from: '국세청',
  },
  {
    key: 'eitc', title: '근로·자녀장려금 정기 신청', who: ['worker', 'freelance', 'parent'], cat: 'money', hard: true, lead: 21,
    why: '기간이 지나면 받을 돈이 5% 줄어요.',
    on: win(5, 1, 5, 31), steps: '대상 여부 확인:3|홈택스나 전화로 신청:5|계좌 확인:1',
    url: 'https://www.hometax.go.kr', from: '국세청',
  },
  {
    key: 'car-1', title: '자동차세 1기분 내기', who: ['car'], cat: 'money', hard: true, lead: 10, why: '1월에 연납했다면 넘겨도 돼요.',
    on: win(6, 16, 6, 30), steps: '고지서 확인:2|위택스에서 내기:3', url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'car-2', title: '자동차세 2기분 내기', who: ['car'], cat: 'money', hard: true, lead: 10, why: '1월에 연납했다면 넘겨도 돼요.',
    on: win(12, 16, 12, 31), steps: '고지서 확인:2|위택스에서 내기:3', url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'prop-1', title: '재산세 내기 (7월)', who: ['home'], cat: 'money', hard: true, lead: 10, why: '주택분 절반과 건물분이에요. 늦으면 가산금이 붙어요.',
    on: win(7, 16, 7, 31), steps: '고지서 확인:2|위택스에서 내기:3', url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'prop-2', title: '재산세 내기 (9월)', who: ['home'], cat: 'money', hard: true, lead: 10, why: '주택분 나머지 절반과 토지분이에요.',
    on: win(9, 16, 9, 30), steps: '고지서 확인:2|위택스에서 내기:3', url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'resident', title: '주민세 내기', who: ['worker', 'freelance', 'jobless', 'renter', 'home', 'parent'], cat: 'money', hard: true, lead: 10,
    why: '세대주에게 나오는 만 원 안팎의 세금이에요.',
    on: win(8, 16, 8, 31), steps: '고지서 확인:2|위택스에서 내기:3', url: 'https://www.wetax.go.kr', from: '위택스',
  },
  {
    key: 'checkup', title: '나라에서 해주는 건강검진 받기', who: [], cat: 'body', lead: 365,
    why: '올해 대상이에요. 연말엔 예약이 꽉 차서 지금이 편해요.',
    on: (y) => [`${y}-01-01`, `${y}-12-31`],
    only: (me, y) => !!me.birthYear && me.birthYear % 2 === y % 2 && y - me.birthYear >= 20,
    steps: '건강보험공단에서 대상 확인:3|가까운 병원 고르기:4|예약 전화하기:4|전날 밤 금식 알림 켜기:1',
    docs: ['신분증'],
    url: 'https://www.nhis.or.kr', from: '국민건강보험공단',
  },
  {
    key: 'enroll-1', title: '1학기 수강신청·등록금 일정 확인', who: ['student'], cat: 'study', guess: true, hard: true, lead: 21,
    why: '학교마다 날짜가 달라요. 학교 공지 주소를 주면 제가 지켜볼게요.',
    on: (y) => [`${y}-01-15`, `${y}-02-20`],
    steps: '학사일정 페이지 열기:2|수강신청 날짜 적기:2|등록금 납부 기간 적기:2|담을 과목 정하기:10',
    url: 'https://www.academyinfo.go.kr', from: '대학 공통 (예년 기준)',
  },
  {
    key: 'enroll-2', title: '2학기 수강신청·등록금 일정 확인', who: ['student'], cat: 'study', guess: true, hard: true, lead: 21,
    why: '학교마다 날짜가 달라요. 학교 공지 주소를 주면 제가 지켜볼게요.',
    on: (y) => [`${y}-07-20`, `${y}-08-20`],
    steps: '학사일정 페이지 열기:2|수강신청 날짜 적기:2|등록금 납부 기간 적기:2|담을 과목 정하기:10',
    url: 'https://www.academyinfo.go.kr', from: '대학 공통 (예년 기준)',
  },
  {
    key: 'youth-rent', title: '청년 월세 지원 신청 확인', who: ['renter'], cat: 'money', guess: true, lead: 30,
    why: '조건이 맞으면 월 최대 20만 원이에요. 2026년엔 3월 말부터 5월 말까지 받았어요.',
    on: (y) => [`${y}-03-30`, `${y}-05-29`],
    only: (me, y) => !me.birthYear || (y - me.birthYear >= 19 && y - me.birthYear <= 35),
    steps: '복지로에서 올해 공고 확인:3|자가진단 해보기:4|계약서와 이체 내역 모으기:6|신청하기:10',
    docs: ['임대차계약서', '월세 이체 증빙', '가족관계증명서'],
    url: 'https://www.bokjiro.go.kr', from: '복지로 (2026년 기준)',
  },
  {
    key: 'license', title: '운전면허 갱신 대상인지 확인', who: ['license', 'car'], cat: 'admin', lead: 20,
    why: '2026년부터 갱신 기간이 생일 앞뒤 6개월로 바뀌었어요. 면허증에 적힌 날짜와 다를 수 있어요.',
    on: (y) => [`${y}-01-04`, `${y}-02-28`],
    steps: '안전운전 통합민원 열기:2|내 갱신 기간 조회:2|대상이면 온라인 신청:8',
    docs: ['최근 6개월 사진', '면허증'],
    url: 'https://www.safedriving.or.kr', from: '한국도로교통공단',
  },
  {
    key: 'passport', title: '여권 만료일 확인', who: ['passport'], cat: 'admin', lead: 20,
    why: '6개월 넘게 남아 있어야 들어갈 수 있는 나라가 많아요.',
    on: (y) => [`${y}-01-04`, `${y}-03-31`],
    steps: '여권 꺼내 만료일 보기:2|1년 안쪽이면 사진 찍기:15|정부24에서 재발급 신청:8',
    docs: ['여권용 사진', '기존 여권'],
    url: 'https://www.gov.kr', from: '정부24',
  },
  {
    key: 'secretary', title: '국민비서 알림 켜두기', who: [], cat: 'admin', lead: 9999,
    why: '과태료·세금·검진 안내를 카카오톡이나 네이버로 받아요. 한 번만 켜두면 돼요.',
    on: (y) => [`${y}-01-01`, `${y}-12-31`],
    steps: '국민비서 열기:1|받을 앱 고르기:1|알림 전부 켜기:2',
    url: 'https://www.ips.go.kr', from: '국민비서 구삐',
  },
];

const parseSteps = (s: string) => s.split('|').map((x) => ({ t: x.slice(0, x.lastIndexOf(':')), min: +x.slice(x.lastIndexOf(':') + 1) }));

export interface CivicHit {
  key: string;
  title: string;
  start: LT;
  end: LT;
  open: boolean;
  guess: boolean;
  hard: boolean;
  item: Civic;
}

/** 이 사람에게 해당하는, 앞으로 1년의 행정 일정 */
export function civicFor(me: Profile, now: LT, horizon = 365): CivicHit[] {
  const y = +now.slice(0, 4);
  const out: CivicHit[] = [];
  for (const it of CIVIC) {
    if (it.who.length && !it.who.some((r) => me.roles.includes(r))) continue;
    for (const yy of [y, y + 1]) {
      if (it.only && !it.only(me, yy)) continue;
      const w = it.on(yy);
      if (!w) continue;
      const end = w[2] ? `${w[1]}T${w[2]}` : at(w[1], 1439);
      const start = at(w[0], 0);
      if (end <= now || diff(now, start) > horizon * 1440) continue;
      out.push({ key: `${it.key}:${yy}`, title: it.title, start, end, open: start <= now, guess: !!it.guess, hard: !!it.hard, item: it });
      break;
    }
  }
  return out.sort((a, b) => a.end.localeCompare(b.end));
}

/** 지금 권할 것: 창이 열렸거나 lead일 안에 마감이 오는 것 */
export function civicDue(me: Profile, now: LT): CivicHit[] {
  return civicFor(me, now).filter((h) => {
    if (me.civicSeen.includes(h.key)) return false;
    return dayOf(now) >= addDays(dayOf(h.end), -h.item.lead) || h.open;
  });
}

/** 한 해 내내 열려 있어서 마감이라고 부를 수 없는 것 */
export const always = (h: CivicHit): boolean => h.start.slice(5, 10) === '01-01' && h.end.slice(5, 10) === '12-31' && !h.item.hard;
export function civicFinding(h: CivicHit, now: LT): Omit<Finding, 'id' | 'u'> {
  return {
    k: 'find', key: h.key, title: h.title, why: h.item.why, due: always(h) ? undefined : h.end, start: h.start, guess: h.guess || undefined, hard: h.hard || undefined,
    steps: parseSteps(h.item.steps), docs: h.item.docs ?? [], url: h.item.url, from: h.item.from, state: 'new', at: now, cat: h.item.cat,
  };
}

/** AI 없이도 "장학금 언제야?"에 답하기 */
export function civicSearch(q: string, now: LT): CivicHit[] {
  const all: Role[] = ['student', 'worker', 'freelance', 'jobless', 'renter', 'home', 'car', 'parent', 'license', 'passport'];
  const y = +now.slice(0, 4);
  const me = { roles: all, civicSeen: [], birthYear: y - 30 + ((y - 30) % 2 === y % 2 ? 0 : 1) } as unknown as Profile;
  const words = q.replace(/[?!.,]/g, ' ').split(/\s+/).map((w) => w.replace(/(은|는|이|가|을|를|의|에|언제야|언제|기간|신청|마감|일정|알아봐|확인|챙겨)$/g, '')).filter((w) => w.length >= 2);
  return civicFor(me, now).filter((h) => words.some((w) => h.title.replace(/\s/g, '').includes(w) || (w.length >= 3 && h.item.why.includes(w))));
}
