import type { Kind } from './types';
import { guessKind } from './library';
import { addDays, dayKey, diffDays, parseYmd, ymd } from './time';

/**
 * 말하듯 쏟아낸 한국어를 약속 / 할 일 / 매일 하는 일로 나눈다.
 * 전부 기기 안에서 돌아간다. 틀릴 수 있으니 화면에서 한 번에 고칠 수 있게 근거(ambiguous)를 남긴다.
 */
export interface Parsed {
  raw: string;
  type: 'appt' | 'task' | 'rhythm';
  title: string;
  kind: Kind;
  date?: string; // YYYY-MM-DD (달력 날짜)
  time?: string; // HH:MM
  /** 오전/오후를 짐작한 경우 */
  ambiguous?: boolean;
  deadline?: boolean;
  out?: boolean;
  days?: number[];
  anchor?: 'wake' | 'morning' | 'noon' | 'evening' | 'bed' | 'time';
  med?: boolean;
}

const NUM: Record<string, number> = {
  한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9,
  열: 10, 열한: 11, 열두: 12, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10,
  하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 열흘: 10, 십오: 15, 이십: 20, 삼십: 30, 사십: 40, 오십: 50,
};
const NW = '열두|열한|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉';
const SINO = '오십|사십|삼십|이십|십오|십|오';
const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
const WEEK = '일월화수목금토';
const p2 = (x: number) => String(x).padStart(2, '0');

const ACTION = '빨래|청소|설거지|전화|예약|운동|정리|장보기|샤워|공부|제출|신청|답장|결제|주문|확인|반납|세탁|산책|준비|연락|회신|등록|구매|환불|요리|세수|양치|분리수거|이체|송금|접수|수정|작성|신고';

/** 한 덩어리를 일 하나씩으로 나눈다. 음성 입력은 문장부호가 없으므로 이음말도 경계로 본다. */
export function splitDump(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(new RegExp(`(${ACTION})\\s?하고\\s`, 'g'), '$1하기\n')
    .replace(/야\s?(하|되|돼)고\s/g, '야 해\n')
    .replace(/\s(그리고|그다음에|그 다음에|그담에|아 맞다|아 참|아참|아 그리고|그리구|또)\s/g, '\n')
    .replace(/^(그리고|아 맞다|아 참|아참|또)\s/gm, '')
    .split(/[\n,，、;·•]+|[.。!?]+(?=\s|$)|\s\/\s/)
    .map((s) => s.replace(/^[\s\-*ㆍ\d]*[-*ㆍ]\s*|^\d+[.)]\s+/, '').trim())
    .filter((s) => s.length > 1);
}

// ── 동사 되돌리기: '가야' → '가기', '치워야' → '치우기'
const CHO = 0xac00;
const dec = (c: string) => {
  const k = c.charCodeAt(0) - CHO;
  return k < 0 || k > 11171 ? null : { i: Math.floor(k / 588), m: Math.floor((k % 588) / 28), f: k % 28 };
};
const com = (i: number, m: number, f = 0) => String.fromCharCode(CHO + i * 588 + m * 28 + f);
const IRREG: [RegExp, string][] = [
  [/누워$/, '눕'], [/구워$/, '굽'], [/도와$/, '돕'], [/주워$/, '줍'], [/해$/, '하'], [/켜$/, '켜'], [/펴$/, '펴'],
  [/물어$/, '묻'], [/(?<![만흔떠])들어$/, '듣'], [/걸어$/, '걸'], [/들러$/, '들르'], [/따라$/, '따르'],
];

export function stem(v: string): string {
  for (const [re, to] of IRREG) if (re.test(v)) return v.replace(re, to);
  const last = dec(v[v.length - 1]);
  if (!last || last.f) return v;
  const head = v.slice(0, -1);
  const prev = head ? dec(head[head.length - 1]) : null;
  const ch = v[v.length - 1];
  if ((ch === '아' || ch === '어') && head) return head;
  if ((ch === '라' || ch === '러') && prev?.f === 8) return head.slice(0, -1) + com(prev.i, prev.m) + '르';
  if (last.m === 6) return head + com(last.i, 20); // ㅕ → ㅣ
  if (last.m === 14) return head + com(last.i, 13); // ㅝ → ㅜ
  if (last.m === 9) return head + com(last.i, 8); // ㅘ → ㅗ
  if (last.m === 4 && ch !== '서') return head + com(last.i, 18); // ㅓ → ㅡ
  return v;
}

export function tidyTitle(s: string): string {
  let t = s.replace(/\s+/g, ' ').trim();
  t = t.replace(/^(에|까지|부터|쯤|정도|에는|엔|안에|전까지|전에|나|내가|나는|난|꼭|좀)\s+/, '').trim();
  // '…야 한다' 꼴
  const must = t.match(/^(.*?)([가-힣]+)야\s?(하는데|되는데|돼요|해요|한다|하는|할|되는|하|돼|되|해|함|됨|됨요|지|겠다|겠어|겠네|겠음)(?:\s*(거|것|일))?\s*$/);
  if (must) t = must[1] + stem(must[2]) + '기';
  t = t
    .replace(/([가-힣])는\s?(?:거|것|걸)\s?(?:잊지|까먹지|기억).*$/, '$1기')
    .replace(/\s*(하는\s?)?(거|것)?\s?(잊지\s?(말기|말자|마)|까먹지\s?(말기|말자|마)|기억하기)$/, '')
    .replace(/\s*(이|가)?\s?(있음|있어요|있어|있다|잡힘|잡혔어|잡았어)$/, '')
    .replace(/하자$/, '하기').replace(/할\s?것$|할\s?거$/, '하기')
    .replace(/(을|를)\s(?=[가-힣]+기$)/, ' ')
    .replace(/\s*(에|까지|부터|쯤)$/, '')
    .replace(/^[,.\s]+|[,.\s]+$/g, '');
  return t.trim();
}

const HOME_RE = /전화|통화|화상|온라인|줌|zoom|재택|집에서|먹기|보기$|보내기|방송|라이브|인강|마시기|쓰기|제출|알람/i;

export function parseLine(raw: string, now = Date.now(), dayStart = 4): Parsed {
  let s = ` ${raw.trim()} `;
  const today = dayKey(now, dayStart);
  const nowD = new Date(now);
  let date: string | undefined;
  let time: string | undefined;
  let ambiguous = false;
  let days: number[] | undefined;
  let anchor: Parsed['anchor'];
  let deadline = false;
  let weekdayToday = false;
  const eat = (re: RegExp, f: (m: RegExpMatchArray) => boolean | void) => {
    const m = s.match(re);
    if (!m) return false;
    if (f(m) === false) return false;
    s = s.slice(0, m.index!) + ' ' + s.slice(m.index! + m[0].length);
    return true;
  };
  const fromNow = (ms: number) => {
    const d = new Date(now + ms);
    date = ymd(d);
    time = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };

  // 1. 지금부터 얼마 뒤
  const AFTER = '(?:\\s?(?:뒤에?|후에?|있다가|이따가?))';
  eat(new RegExp(`(\\d+|${NW})\\s?시간\\s?(?:(반)|(\\d+|${SINO})\\s?분)?${AFTER}`), (m) =>
    fromNow((n(m[1]) * 60 + (m[2] ? 30 : m[3] ? n(m[3]) : 0)) * 60000)) ||
    eat(new RegExp(`(\\d+|${SINO})\\s?분${AFTER}`), (m) => fromNow(n(m[1]) * 60000)) ||
    eat(new RegExp(`(\\d+)\\s?일${AFTER}|(하루|이틀|사흘|나흘|열흘)${AFTER}`), (m) => { date = addDays(today, n(m[1] ?? m[2])); }) ||
    eat(new RegExp(`(\\d+|일|이|삼|한|두)\\s?주일?${AFTER}`), (m) => { date = addDays(today, n(m[1]) * 7); });

  // 2. 되풀이
  const all = [0, 1, 2, 3, 4, 5, 6];
  eat(/매일(마다)?|날마다|하루\s?(한|두|세)\s?번/, () => { days = all; }) ||
    eat(/평일(마다|에는|에)?|주중(마다|에는|에)?/, () => { days = [1, 2, 3, 4, 5]; }) ||
    eat(/주말\s?마다|매\s?주말/, () => { days = [0, 6]; }) ||
    eat(/매주\s?([일월화수목금토](?:\s?[,·]?\s?[일월화수목금토])*)(?:요일)?(?:\s?마다)?(?=\s|에|$)/, (m) => { days = [...m[1]].map((c) => WEEK.indexOf(c)).filter((x) => x >= 0); }) ||
    eat(/([일월화수목금토](?:\s?[일월화수목금토])*)요일\s?마다/, (m) => { days = [...m[1]].map((c) => WEEK.indexOf(c)).filter((x) => x >= 0); });
  eat(/(아침|점심|저녁|밤|자기\s?전)\s?마다/, (m) => {
    days ??= all;
    anchor = m[1] === '아침' ? 'morning' : m[1] === '점심' ? 'noon' : m[1] === '저녁' ? 'evening' : 'bed';
  });
  if (days) {
    anchor ??
      (eat(/일어나(서|면|자마자)|기상\s?후/, () => { anchor = 'wake'; }) ||
        eat(/자기\s?전(에|까지)?/, () => { anchor = 'bed'; }) ||
        eat(/(?:^|\s)(아침|점심|저녁|밤)(에|식후|\s?먹고(\s?나서)?)?(?=\s(?!\d|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉|먹기))/, (m) => {
          anchor = m[1] === '아침' ? 'morning' : m[1] === '점심' ? 'noon' : m[1] === '저녁' ? 'evening' : 'bed';
        }));
  }

  // 3. 날짜
  if (!date && !days) {
    const wd = (c: string) => WEEK.indexOf(c);
    const dow = parseYmd(today).getDay();
    const mon = addDays(today, -((dow + 6) % 7));
    const inWeek = (w: number, c: string) => addDays(mon, w * 7 + ((wd(c) + 6) % 7));
    eat(/(\d{4})[-./년]\s?(\d{1,2})[-./월]\s?(\d{1,2})일?/, (m) => { date = `${m[1]}-${p2(+m[2])}-${p2(+m[3])}`; }) ||
      eat(/(\d{1,2})\s?월\s?(\d{1,2})\s?일/, (m) => { date = monthDay(+m[1], +m[2], today); }) ||
      eat(/(?<![\d:])(\d{1,2})\/(\d{1,2})(?![\d/])/, (m) => (+m[1] <= 12 && +m[2] <= 31 ? void (date = monthDay(+m[1], +m[2], today)) : false)) ||
      eat(/다다음\s?주\s?([일월화수목금토])요일/, (m) => { date = inWeek(2, m[1]); }) ||
      eat(/(다음|담)\s?주\s?([일월화수목금토])(요일)?(?=\s|에|까지)/, (m) => { date = inWeek(1, m[2]); }) ||
      eat(/이번\s?주\s?([일월화수목금토])(요일)?(?=\s|에|까지)/, (m) => {
        date = inWeek(0, m[1]);
        if (diffDays(today, date) < 0) date = inWeek(1, m[1]);
      }) ||
      eat(/내일\s?모레|모레|낼모레/, () => { date = addDays(today, 2); }) ||
      eat(/글피/, () => { date = addDays(today, 3); }) ||
      eat(/내일|낼(?=\s)/, () => { date = addDays(today, 1); }) ||
      eat(/오늘(\s?중으로|\s?안에)?|이따가?(?=\s)/, () => { date = today; }) ||
      eat(/다음\s?달\s?(\d{1,2})일/, (m) => {
        const d = parseYmd(today);
        date = ymd(new Date(d.getFullYear(), d.getMonth() + 1, +m[1]));
      }) ||
      eat(/이번\s?주말|(?<=\s)주말/, () => { date = inWeek(0, '토'); if (diffDays(today, date) < 0) date = today; }) ||
      eat(/다음\s?주말/, () => { date = inWeek(1, '토'); }) ||
      eat(/이번\s?주(\s?안에|\s?중으로|까지)/, () => { date = inWeek(0, '일'); deadline = true; }) ||
      eat(/([일월화수목금토])요일/, (m) => { date = addDays(today, (wd(m[1]) - dow + 7) % 7 || 7); if (wd(m[1]) === dow) weekdayToday = true; }) ||
      eat(/(?<=\s)(\d{1,2})일(?=\s|에|까지)/, (m) => {
        const d = parseYmd(today);
        let c = new Date(d.getFullYear(), d.getMonth(), +m[1]);
        if (c < d) c = new Date(d.getFullYear(), d.getMonth() + 1, +m[1]);
        date = ymd(c);
      });
  }

  // 4. 시각
  if (!time) {
    const set = (mer: string | undefined, h: number, mi: number) => {
      if (h > 24 || mi > 59) return false;
      let guess = false;
      if (mer && /오후|저녁|밤|낮|점심/.test(mer)) {
        if (h < 12 && !(mer === '점심' && h >= 11) && !(mer === '낮' && h >= 10)) h += 12;
        else if (h === 12 && mer === '밤') { h = 0; bump = true; }
      } else if (mer && /오전|새벽|아침/.test(mer)) {
        if (h === 12) h = 0;
      } else if (h >= 1 && h <= 11) {
        guess = true;
        if (h <= 6) h += 12;
        else if ((!date || date === today) && !days) {
          const at = new Date(nowD); at.setHours(h, mi, 0, 0);
          if (at.getTime() < now && h + 12 < 24) h += 12;
        }
      }
      if (h === 24) { h = 0; bump = true; }
      ambiguous = guess;
      time = `${p2(h)}:${p2(mi)}`;
      return true;
    };
    let bump = false;
    const MER = '(오전|오후|아침|점심|낮|저녁|밤|새벽)?\\s?(?:에\\s)?';
    eat(new RegExp(`${MER}(\\d{1,2})\\s?시\\s?(?:(반)|(\\d{1,2}|${SINO})\\s?분)?`), (m) => set(m[1], +m[2], m[3] ? 30 : m[4] ? n(m[4]) : 0)) ||
      eat(new RegExp(`${MER}(?<![가-힣])(${NW})\\s?시(?!간|작)\\s?(?:(반)|(\\d{1,2}|${SINO})\\s?분)?`), (m) => set(m[1], n(m[2]), m[3] ? 30 : m[4] ? n(m[4]) : 0)) ||
      eat(new RegExp(`${MER}(\\d{1,2}):(\\d{2})`), (m) => set(m[1] ?? (+m[2] === 0 || m[2].startsWith('0') ? '오전' : undefined), +m[2], +m[3])) ||
      eat(/정오/, () => void set('낮', 12, 0)) ||
      eat(/자정/, () => void set(undefined, 24, 0));
    if (time && bump) date = addDays(date ?? today, 1);
    if (time && !date && !days) {
      date = today;
      const [h, mi] = (time as string).split(':').map(Number);
      const at = new Date(nowD); at.setHours(h, mi, 0, 0);
      if (at.getTime() <= now && !bump) date = ymd(new Date(at.getTime() + 86400000));
      else date = ymd(at);
      if (bump) date = addDays(today, 1);
    }
    if (time && weekdayToday) {
      const [h, mi] = (time as string).split(':').map(Number);
      const at = new Date(nowD); at.setHours(h, mi, 0, 0);
      if (at.getTime() > now) date = today;
    }
  }

  if (/^\s*까지|\s까지(?=\s)|마감/.test(s)) deadline = true;
  s = s.replace(/(?<=^|\s)까지(?=\s)/, ' ');
  const title = tidyTitle(s) || tidyTitle(raw) || raw.trim();
  const kind = guessKind(title);
  const med = /약\s?(먹|챙|복용)|^약$|복약|콘서타|메디키넷|아토목|항우울|처방약/.test(title) || undefined;

  if (days) {
    return { raw, type: 'rhythm', title: title === '약' ? '약 먹기' : title, kind: med ? 'body' : kind, days, anchor: time ? 'time' : anchor ?? 'morning', time, ambiguous, med };
  }
  if (time && !deadline) {
    return { raw, type: 'appt', title, kind, date, time, ambiguous, out: !HOME_RE.test(title) };
  }
  return { raw, type: 'task', title, kind, date, time, ambiguous: time ? ambiguous : undefined, deadline: deadline || undefined };
}

function monthDay(m: number, d: number, today: string): string {
  const t = parseYmd(today);
  let c = new Date(t.getFullYear(), m - 1, d);
  if (c.getTime() < t.getTime() - 60 * 86400000) c = new Date(t.getFullYear() + 1, m - 1, d);
  return ymd(c);
}

export function parseDump(text: string, now = Date.now(), dayStart = 4): Parsed[] {
  const out: Parsed[] = [];
  let lastDate: string | undefined;
  for (const line of splitDump(text)) {
    const p = parseLine(line, now, dayStart);
    // "내일 3시 치과, 5시 미용실" → 둘 다 내일
    if (p.type === 'appt' && lastDate && !/오늘|내일|모레|요일|월|일|주|뒤|후/.test(line.replace(/요일마다/, ''))) p.date = lastDate;
    if (p.type !== 'rhythm' && p.date) lastDate = p.date;
    out.push(p);
  }
  return out;
}
