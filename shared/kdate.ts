import type { Day, LT, Repeat } from './types.ts';
import { add, addDays, at, dayOf, dow, lastDom, minOfDay, ymd } from './time.ts';

/**
 * 한국어 일정 문장 해석기.
 * "내일 3시 치과", "1/7 18시까지 장학금", "매주 화목 저녁 운동 30분" 같은 말을
 * 날짜·시각·마감·반복·소요시간과 깨끗한 제목으로 나눈다. AI 없이도 앱이 돌아가게 하는 바닥이다.
 */
export interface Parsed {
  title: string;
  /** 시각이 정해진 약속 */
  at?: LT;
  /** 마감 */
  due?: LT;
  /** 날짜만 있음: 그날 하면 되는 일 */
  on?: Day;
  min?: number;
  rep?: Repeat;
  /** 반복 일정의 시각 (분) */
  repAt?: number;
}

const WD = '일월화수목금토';
const KNUM: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
const KDAYS: Record<string, number> = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 일주일: 7, 열흘: 10, 보름: 15 };
const PART: [RegExp, number][] = [
  [/퇴근\s*(?:하고|후|길에?)/, 19 * 60],
  [/점심\s*먹고(?:\s*나서)?/, 13 * 60],
  [/저녁\s*먹고(?:\s*나서)?/, 20 * 60],
  [/아침\s*먹고(?:\s*나서)?/, 9 * 60],
  [/(?:자기|잠들기)\s*전에?/, 22 * 60 + 30],
  [/점심(?:때|시간|에)/, 12 * 60 + 30],
  [/새벽에?/, 6 * 60],
  [/아침에?(?=\s|$|까지)/, 8 * 60],
  [/오전에?(?=\s|$|중|까지)/, 10 * 60],
  [/낮에/, 13 * 60],
  [/오후에?(?=\s|$|까지)/, 14 * 60],
  [/저녁에?(?=\s|$|까지)/, 19 * 60],
  [/밤에?(?=\s|$|까지)/, 21 * 60],
];

class Cutter {
  s: string;
  constructor(s: string) {
    this.s = s;
  }
  take(re: RegExp): RegExpExecArray | null {
    const m = re.exec(this.s);
    if (!m) return null;
    this.s = this.s.slice(0, m.index) + ' \u0001 ' + this.s.slice(m.index + m[0].length);
    return m;
  }
}

function hour24(h: number, mark: string | undefined, ctx: string): number {
  if (h > 12) return h;
  if (mark === '오전' || mark === '새벽' || mark === '아침') return h === 12 ? 0 : h;
  if (mark === '밤') return h === 12 ? 24 : h < 5 ? h + 24 : h + 12;
  if (mark) return h === 12 ? 12 : h + 12;
  if (/일어나|기상|깨/.test(ctx)) return h;
  if (/(?:자기|잠|취침|눕기)\s*$/.test(ctx) && h >= 8) return h + 12;
  return h >= 1 && h <= 7 ? h + 12 : h;
}

const valid = (m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** 연도 없는 월/일: 이미 60일 넘게 지난 날짜면 내년으로 본다 */
export function nearYear(today: Day, m: number, d: number): Day {
  const y = +today.slice(0, 4);
  const c = ymd(y, m, d);
  return c < addDays(today, -60) ? ymd(y + 1, m, d) : c > addDays(today, 305) ? ymd(y - 1, m, d) : c;
}

export function parse(input: string, now: LT): Parsed {
  const today = dayOf(now);
  const c = new Cutter(' ' + input.replace(/\s+/g, ' ').trim() + ' ');
  let rep: Repeat | undefined;
  let day: Day | undefined;
  let mins: number | undefined;
  let min: number | undefined;
  let until = false;
  /** '오후까지'처럼 시각 없이 때만 말한 마감이 끝나는 분 */
  let late: number | undefined;
  let plus: number | undefined;
  let m: RegExpExecArray | null;

  // ── 반복
  const week = (x: string) => [...new Set([...x.replace(/요일|욜/g, '')].map((y) => WD.indexOf(y)).filter((y) => y >= 0))].sort();
  c.s = c.s.replace(/(?<=\s)(?:오늘|내일|모레|[월화수목금토일]요일|\d{1,2}일)(?:은|는|이)?\s*말고\s/g, '');
  if ((m = c.take(/(?:격주|(\d|두)\s*주(?:일)?(?:에\s*한\s*번|마다))(?:로|에|마다)?\s*([월화수목금토일](?:요일|욜))?(?:마다|에)?/))) {
    const d = m[2] ? WD.indexOf(m[2][0]) : dow(today);
    rep = { days: [d], every: m[1] && m[1] !== '두' ? +m[1] : 2, from: addDays(today, (d - dow(today) + 7) % 7) };
  } else if ((m = c.take(/(?<=\s)(새벽|아침|점심|저녁|밤)마다/))) {
    rep = {};
    mins = { 새벽: 360, 아침: 480, 점심: 750, 저녁: 1140, 밤: 1260 }[m[1]];
  } else if ((m = c.take(/매\s*(?:월|달)\s*(\d{1,2})\s*일(?:마다|에)?/))) rep = { dom: +m[1] };
  else if ((m = c.take(/매주\s*([월화수목금토일](?:요일|욜)?(?:\s*[,·\/\s]?\s*[월화수목금토일](?:요일|욜)?(?=[\s,·\/월화수목금토일]|마다|에))*)(?:마다|에)?/)) || (m = c.take(/(?<=\s)([월화수목금토일]{2,6}|[월화수목금토일]요일)\s*마다/)))
    rep = { days: week(m[1]) };
  else if (c.take(/평일(?:마다|에는|에)?/)) rep = { days: [1, 2, 3, 4, 5] };
  else if (c.take(/주말마다/)) rep = { days: [0, 6] };
  else if (c.take(/매일(?:마다)?|날마다/)) rep = {};
  else if (c.take(/매주/)) rep = { days: [dow(today)] };

  // ── 소요 시간 (뒤/후/전이 붙으면 소요 시간이 아니다)
  const NOTDUR = '(?!\\s*(?:뒤|후|전|있다|이따|안에|내에|이내))';
  if ((m = c.take(new RegExp(`(\\d+)\\s*시간\\s*(?:(반)|(\\d+)\\s*분)?\\s*(?:정도|쯤|동안|짜리)?${NOTDUR}`)))) min = +m[1] * 60 + (m[2] ? 30 : +(m[3] ?? 0));
  else if ((m = c.take(new RegExp(`(한|두|세|네|반)\\s*시간\\s*(반)?\\s*(?:정도|쯤|동안|짜리)?${NOTDUR}`)))) min = (m[1] === '반' ? 30 : KNUM[m[1]] * 60) + (m[2] ? 30 : 0);
  else if ((m = c.take(new RegExp(`(?<![시\\d]\\s*)(\\d+)\\s*분\\s*(?:정도|쯤|동안|짜리|만)?${NOTDUR}`)))) min = +m[1];

  // ── 상대 시각
  if ((m = c.take(/(\d+|한|두|세|네)\s*(시간|분)\s*(반)?\s*(?:뒤|후|있다가|이따가?)에?/))) {
    const n = KNUM[m[1]] ?? +m[1];
    plus = m[2] === '시간' ? n * 60 + (m[3] ? 30 : 0) : n;
  } else if ((m = c.take(/(\d+|한|두|세)\s*(일|주일?|달|개월)\s*(?:뒤|후)에?/))) {
    const n = KNUM[m[1]] ?? +m[1];
    if (m[2] === '일') day = addDays(today, n);
    else if (m[2].startsWith('주')) day = addDays(today, n * 7);
    else {
      const y = +today.slice(0, 4);
      const mo = +today.slice(5, 7) + n;
      const yy = y + Math.floor((mo - 1) / 12);
      const mm = ((mo - 1) % 12) + 1;
      day = ymd(yy, mm, Math.min(+today.slice(8), lastDom(yy, mm)));
    }
  } else if ((m = c.take(/(하루|이틀|사흘|나흘|닷새|일주일|열흘|보름)\s*(?:뒤|후)에?/))) day = addDays(today, KDAYS[m[1]]);
  else if ((m = c.take(/(일주일|하루|이틀|사흘|열흘|(\d+|한|두|세)\s*(일|주일?))\s*(?:안에|안으로|내로|이내에?|내에)/))) {
    day = addDays(today, m[2] ? (KNUM[m[2]] ?? +m[2]) * (m[3] === '일' ? 1 : 7) : KDAYS[m[1]]);
    until = true;
  } else if ((m = c.take(/(?<=\s)d\s*-\s*(\d{1,3}|day)(?=\s)/i))) {
    day = addDays(today, +m[1] || 0);
    until = true;
  }

  // ── 날짜
  if (!day) {
    if ((m = c.take(/(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*(?:일|\.(?!\d))?/)) && valid(+m[2], +m[3])) day = ymd(+m[1], +m[2], +m[3]);
    else if ((m = c.take(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)) && valid(+m[1], +m[2])) day = nearYear(today, +m[1], +m[2]);
    else if ((m = /(?<![\d.])(\d{1,2})\s*[\/.]\s*(\d{1,2})(?![\d.]*\d|\s*(?:시간|점|배|%|만|천|kg|km|cm|L|리터|인분|개|번|도))/.exec(c.s)) && valid(+m[1], +m[2])) {
      c.take(/(?<![\d.])(\d{1,2})\s*[\/.]\s*(\d{1,2})\.?/);
      day = nearYear(today, +m[1], +m[2]);
    } else if ((m = c.take(/(?:다음|담)\s*(?:달|월)\s*(?:(\d{1,2})\s*일|(초|말|중순))/))) {
      const mo = +today.slice(5, 7) + 1;
      const y = +today.slice(0, 4) + (mo > 12 ? 1 : 0);
      const mm = ((mo - 1) % 12) + 1;
      day = m[1] ? ymd(y, mm, +m[1]) : m[2] === '초' ? ymd(y, mm, 5) : m[2] === '말' ? ymd(y, mm, lastDom(y, mm)) : ymd(y, mm, 15);
    } else if (c.take(/(?:이번\s*달|이달)\s*말?(?:일)?(?:\s*안에|\s*내로|까지)|월말|말일/)) {
      day = ymd(+today.slice(0, 4), +today.slice(5, 7), lastDom(+today.slice(0, 4), +today.slice(5, 7)));
      until = true;
    } else if (c.take(/글피/)) day = addDays(today, 3);
    else if (c.take(/내일\s*모레|모레|낼모레/)) day = addDays(today, 2);
    else if (c.take(/내일|낼(?=\s|까지)/)) day = addDays(today, 1);
    else if (c.take(/오늘\s*밤(?!\s*(?:\d|열|아홉|여덟|한\s*시|두\s*시))/)) [day, mins, late] = [today, 21 * 60, 1439];
    else if (c.take(/오늘(?:\s*(?:중|안)(?:에|으로)?)?|이따가?(?=\s)/)) day = today;
    else if ((m = c.take(/(다다음|다음|담|차|이번|금)?\s*주\s*([월화수목금토일])(?:요일|욜)?(?=\s|까지|에|날|$|\u0001)/)) || (m = c.take(/(?<=[\s\u0001])(?:돌아오는\s*|오는\s*)?(다다음|다음|담|이번)?\s*([월화수목금토일])(?:요일|욜)(?:날)?/))) {
      const wd = WD.indexOf(m[2]);
      const mon = addDays(today, -((dow(today) + 6) % 7));
      const wk = m[1] === '다다음' ? 2 : m[1] && /다음|담|차/.test(m[1]) ? 1 : 0;
      day = addDays(mon, wk * 7 + ((wd + 6) % 7));
      if (!m[1] && day < today) day = addDays(day, 7);
    } else if ((m = c.take(/(다음\s*주|이번\s*주|다음|이번)?\s*주말/))) {
      const mon = addDays(today, -((dow(today) + 6) % 7));
      day = addDays(mon, (m[1]?.startsWith('다음') ? 7 : 0) + 5);
      if (day < today) day = today;
    } else if ((m = c.take(/(다음|담|이번)\s*주(?:\s*(?:중|안)(?:에|으로)?|까지)/))) {
      const mon = addDays(today, -((dow(today) + 6) % 7));
      day = addDays(mon, (m[1] === '이번' ? 0 : 7) + 4);
      if (day < today) day = addDays(mon, 6);
      until = true;
    } else if ((m = c.take(/(?<=[\s\u0001])(?:이번\s*달\s*|이달\s*)?(\d{1,2})\s*일(?=\s|에|까지|날|$|\u0001)(?!\s*(?:뒤|후|간|동안|전|째|차))/)) && +m[1] >= 1 && +m[1] <= 31) {
      let y = +today.slice(0, 4);
      let mo = +today.slice(5, 7);
      if (+m[1] < +today.slice(8)) mo++;
      if (mo > 12) [y, mo] = [y + 1, 1];
      day = ymd(y, mo, Math.min(+m[1], lastDom(y, mo)));
    }
  }
  c.take(/\(\s*[월화수목금토일]\s*\)/);

  // ── 시각
  const M = '(새벽|아침|오전|낮|오후|저녁|밤)?\\s*';
  if ((m = c.take(new RegExp(`${M}(?<!\\d)(\\d{1,2})(?::(\\d{2})|\\s*시\\s*(반)?)?\\s*(?:~|-|–|에서|부터)\\s*${M}(\\d{1,2})(?::(\\d{2})|\\s*시\\s*(반)?)(?!간)(?:\\s*까지)?`))) && +m[2] <= 24 && +m[6] <= 24) {
    const a = (m[3] && !m[1] ? +m[2] : hour24(+m[2], m[1] ?? (+m[6] === 12 ? '오전' : undefined), input)) * 60 + (m[4] ? 30 : +(m[3] ?? 0));
    let b = +m[6] * 60 + (m[8] ? 30 : +(m[7] ?? 0));
    while (b <= a) b += 720;
    mins = a;
    if (b - a <= 600) min ??= b - a;
  } else
  if ((m = c.take(/(새벽|아침|오전|낮|오후|저녁|밤)?\s*(?<!\d)(\d{1,2})\s*:\s*(\d{2})(?!\d)/)) && +m[2] <= 24) mins = (m[1] ? hour24(+m[2], m[1], input) : +m[2]) * 60 + +m[3];
  else if ((m = c.take(/(새벽|아침|오전|낮|오후|저녁|밤)?\s*(?<!\d)(\d{1,2})\s*시(?!간)\s*(?:(\d{1,2})\s*분|(반))?/)) && +m[2] <= 24)
    mins = hour24(+m[2], m[1], input) * 60 + (m[4] ? 30 : +(m[3] ?? 0));
  else if ((m = c.take(/(새벽|아침|오전|낮|오후|저녁|밤)?\s*(?<=\s)(열두|열한|열|아홉|여덟|일곱|여섯|다섯|네|세|두|한)\s*시(?!간)\s*(반)?/)))
    mins = hour24(KNUM[m[2]], m[1], input) * 60 + (m[3] ? 30 : 0);
  else if (c.take(/정오/)) mins = 720;
  else if (c.take(/자정/)) mins = 1440;
  let soft = false;
  if (mins === undefined) {
    for (const [re, v] of PART)
      if (c.take(new RegExp('(?<=[\\s\\u0001])' + re.source))) {
        mins = v;
        late = v <= 540 ? 540 : v <= 600 ? 720 : v < 900 ? 1080 : v < 1200 ? 1260 : 1439;
        soft = true;
        break;
      }
  }

  // ── 마감 표시: 날짜·시각 바로 뒤의 '까지'
  if (c.take(/(?<=\u0001)[\s\u0001]*(?:까지|전까지|마감|이전에?|안에|내로)(?:는|로)?/) || c.take(/\s마감(?=\s)/)) until = true;
  c.take(/(?<=\u0001)\s*(?:에는|에|부터|날|쯤|경)(?=\s)/);

  if (c.take(/\(?\s*(?:급함|급해요?|급하게|긴급|asap)\s*\)?(?=\s)/i)) day ??= today;
  const title = tidy(c.s.replace(/\u0001/g, ' '));
  const out: Parsed = { title: title || input.trim() };
  if (min) out.min = Math.min(min, 600);

  if (rep) {
    out.rep = rep;
    if (mins !== undefined) out.repAt = mins % 1440;
    return out;
  }
  if (plus !== undefined) {
    if (until) out.due = add(now, plus);
    else out.at = add(now, plus);
    return out;
  }
  if (day === undefined && mins !== undefined) {
    day = today;
    if (at(day, mins) <= now && !until && soft && at(day, mins + 240) > now) mins = undefined;
    else if (at(day, mins) <= now && !until) {
      // "3시 치과"를 오후 4시에 적었다면 내일
      day = addDays(today, 1);
    } else if (until && at(day, mins) <= now) day = addDays(today, 1);
  }
  if (day === undefined) return out;
  if (until) out.due = at(day, late ?? mins ?? 1439);
  else if (mins !== undefined && !soft) out.at = at(day, mins);
  else {
    out.on = day;
    if (soft) out.repAt = mins;
  }
  return out;
}

// ── 제목 다듬기 ──────────────────────────────────────────────
const KEEP = '켜펴';
/** '보내야' → '보내기'. 아/어 활용형을 어간으로 되돌린다. */
export function toNoun(stem: string): string {
  const last = stem.at(-1)!;
  const head = stem.slice(0, -1);
  if (last === '해') return head.endsWith(' ') || !head ? head.trim() : head;
  if (last === '써') return head + '쓰기';
  if (last === '꺼') return head + '끄기';
  if ((last === '아' || last === '어') && head) return head + '기';
  if (KEEP.includes(last)) return stem + '기';
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code < 11172 && code % 28 === 0) {
    const cho = Math.floor(code / 588);
    const jung = Math.floor((code % 588) / 28);
    const to: Record<number, number> = { 6: 20, 14: 13, 9: 8, 10: 11 };
    if (to[jung] !== undefined) return head + String.fromCharCode(0xac00 + cho * 588 + to[jung] * 28) + '기';
  }
  return stem + '기';
}

export function tidy(s: string): string {
  let t = s.replace(/\s+/g, ' ').trim();
  t = t.replace(/^(?:[-*•·]|\d+[.)])\s*/, '').replace(/^(?:(?:아|음|어|그|참|맞다|그리고|또|나|나는|저는|일단|혹시)[,\s]+)+/, '');
  // 밀렸다는 말은 이름에 남기지 않는다
  t = t.replace(/^(?:(?:지난\s*(?:주|달|번)|어제|그저께)에?\s*)?(?:못\s*한|못\s*했던|밀린|미룬|미뤄둔)\s+(?=\S)/, '');
  t = t.replace(/\s*(?:꼭|좀|제발|얼른|빨리)\s+/g, ' ');
  t = t.replace(/\s*(?:알려\s*줘|알림\s*(?:줘|해줘)|리마인드(?:해\s*줘)?|잊지\s*말(?:고|기|아줘)|챙겨\s*줘|기억해\s*줘|말해\s*줘)[.!~\s]*$/, '');
  t = t.replace(/[.!~,\s]+$/, '');
  const m = /^(.*?)([가-힣])야\s*(?:지|겠다|겠어|겠는데|겠음|해|해요|함|하고|하는데|하는데요|한다|합니다|됨|돼|돼요|되고|되는데|된다|할\s*듯|할\s*것\s*같아)?$/.exec(t);
  if (m && /[가-힣]/.test(m[2]) && !/[이거]야$/.test(t)) t = toNoun(m[1] + m[2]);
  t = t.replace(/\s*(?:하기|할\s*것|할\s*거|할\s*일)$/, (x) => (t.length - x.length < 2 ? x : ''));
  t = t.replace(/^(?:에|에는|까지|부터|로)\s+/, '').replace(/\s+(?:있음|있어|있다|있고|있는데|잡힘|잡혔어|예정)$/, '');
  t = t.replace(/(?<=[가-힣]{2})(?:을|를)$/, '');
  return t.replace(/\s+/g, ' ').trim();
}

/** 쏟아낸 말을 한 가지 일씩 나눈다 */
export function split(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .replace(/([가-힣]야)\s*(?:되고|하고|하는데|되는데|돼|해|함|됨|해요|돼요)(?=\s+[가-힣\d])/g, '$1\n')
    .replace(/\s(있고|있는데)\s/g, ' $1\n')
    .replace(/(?:^|\s)(?:그리고(?:\s*나서)?|그\s*다음에?|또)\s/g, '\n')
    .split(/\n|[;]|[.!](?=\s|$)|(?<=\?)\s*|,(?!\d)|、|\s\/\s/)
    .map((x) => x.trim())
    .filter((x) => x.replace(/[^가-힣a-zA-Z0-9]/g, '').length >= 2);
}

// ── 공지문에서 기간 뽑기 ────────────────────────────────────
export interface Span {
  start?: LT;
  end: LT;
  quote: string;
  score: number;
}
const DATE =
  "(?:(\\d{4})\\s*[.\\-/년]\\s*|['’‘`](\\d{2})\\s*[.\\-/년]\\s*)?(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})(?!\\d)\\s*(?:일|\\.)?\\s*(?:\\(?\\s*[월화수목금토일](?:요일)?\\s*\\))?\\s*,?\\s*(?:(오전|오후|낮|밤|자정|정오)?\\s*(?:(\\d{1,2})\\s*(?::\\s*(\\d{2})|시(?!간)(?:\\s*(\\d{1,2})\\s*분)?)|(?<=자정|정오)))?";

function readDate(m: (string | undefined)[], today: Day, base?: Day): { d: Day; t?: number } | null {
  const mo = +m[3]!;
  const da = +m[4]!;
  if (!valid(mo, da)) return null;
  const y = m[1] ? +m[1] : m[2] ? 2000 + +m[2] : base ? +base.slice(0, 4) + (mo < +base.slice(5, 7) ? 1 : 0) : undefined;
  if (y !== undefined && (y < 2000 || y > 2100)) return null;
  const d = y ? ymd(y, mo, da) : nearYear(today, mo, da);
  let t: number | undefined;
  if (m[5] === '자정') t = 1439;
  else if (m[5] === '정오') t = 720;
  else if (m[6]) {
    const h = +m[6];
    if (h <= 24) t = Math.min(1439, (m[5] === '오후' || m[5] === '밤' ? (h < 12 ? h + 12 : h) : h) * 60 + +(m[7] ?? m[8] ?? 0));
  }
  return { d, t };
}

export function extractSpans(text: string, now: LT): Span[] {
  const today = dayOf(now);
  const s = text.replace(/[\u00a0\t\r]+/g, ' ').replace(/[〜∼～–—]/g, '~').replace(/ {2,}/g, ' ');
  const out: Span[] = [];
  const used: [number, number][] = [];
  const score = (i: number, j: number) => {
    const before = s.slice(Math.max(0, i - 26), i);
    const after = s.slice(j, j + 12);
    let p = 0;
    if (/(신청|접수|제출|등록|납부|모집|지원|신고|응모|예약|동의)[^.\n]{0,12}$/.test(before)) p += 4;
    if (/(기간|기한|마감|일정|일시)[^.\n]{0,8}$/.test(before)) p += 3;
    if (/^\s*(?:까지|마감|限|한\b|이내|내)/.test(after)) p += 4;
    if (/(작성일|등록일|게시일|수정일|발표|지급|시행|기준|출생|생년)[^\n]{0,8}$/.test(before)) p -= 6;
    return p;
  };
  const quote = (i: number, j: number) => s.slice(Math.max(0, i - 24), Math.min(s.length, j + 10)).replace(/\s+/g, ' ').trim();

  for (const m of s.matchAll(new RegExp(`${DATE}\\s*(?:부터)?\\s*~\\s*(?:(?:${DATE})|(\\d{1,2})\\s*(?:일|\\.)\\s*(?:\\([월화수목금토일]\\))?)`, 'g'))) {
    const a = readDate(m.slice(0, 9), today);
    if (!a) continue;
    const b = m[17] ? { d: a.d.slice(0, 8) + m[17].padStart(2, '0'), t: undefined } : readDate([undefined, ...m.slice(9, 17)], today, a.d);
    if (!b || b.d < a.d || (m[17] && b.d === a.d) || !/^\d{4}-\d\d-\d\d$/.test(b.d) || +b.d.slice(8) > 31) continue;
    used.push([m.index, m.index + m[0].length]);
    out.push({ start: at(a.d, a.t ?? 0), end: at(b.d, b.t ?? 1439), quote: quote(m.index, m.index + m[0].length), score: 3 + score(m.index, m.index + m[0].length) });
  }
  for (const m of s.matchAll(new RegExp(`(~\\s*)?${DATE}\\s*(까지|마감|限|이내|한(?=[\\s)]))?`, 'g'))) {
    const [i, j] = [m.index, m.index + m[0].length];
    if (used.some(([a, b]) => i < b && j > a)) continue;
    const a = readDate([m[0], ...m.slice(2, 10)], today);
    if (!a) continue;
    if (/^\s*(?:부터)?\s*~/.test(s.slice(j, j + 6))) continue; // 끝이 잘린 기간: 시작일을 마감으로 읽지 않는다
    const mark = m[1] || m[10];
    const p = score(i, j) + (mark ? 4 : 0);
    if (!mark && p < 4) continue;
    out.push({ end: at(a.d, a.t ?? 1439), quote: quote(i, j), score: p });
  }
  return out.filter((x) => x.end >= now).sort((a, b) => b.score - a.score || a.end.localeCompare(b.end));
}

export const isMorning = (t: LT) => minOfDay(t) < 720;
