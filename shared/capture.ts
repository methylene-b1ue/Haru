import type { Cat, Day, LT, Repeat, Source, Task } from './types.ts';
import { breakdown, known, toSteps, uid, type Broken } from './breakdown.ts';
import { parse, split } from './kdate.ts';
import { add, addDays, at, dayOf } from './time.ts';

/** 던져진 말을 무엇으로 받아들일지 */
export type Item =
  | { type: 'task'; title: string; due?: LT; at?: LT; on?: Day; rep?: Repeat; repAt?: number; min?: number; hard?: boolean; ai?: Partial<Broken>; note?: string; src?: Source }
  | { type: 'memo'; text: string }
  | { type: 'park'; text: string }
  | { type: 'ask'; text: string }
  | { type: 'link'; url: string; text: string }
  | { type: 'feel'; text: string };

const URL = /https?:\/\/[^\s<>"']+/;
/** 위급 신호. 과하게 잡더라도 놓치지 않는 쪽을 고른다 */
const CRISIS =
  /죽고\s*싶|자살|자해|목숨을?\s*끊|사라지고\s*싶|없어지고\s*싶|살기\s*싫|살고\s*싶지\s*않|그만\s*살고|죽어\s*버리|죽을까|죽는\s*게\s*(?:나|낫)|뛰어내리|손목을?\s*긋|끝내고\s*싶/;
const SAFE = /죽고\s*못\s*사|웃겨\s*죽|배고파\s*죽|더워\s*죽|추워\s*죽|피곤해\s*죽|프로젝트.*끝내고\s*싶|일.*끝내고\s*싶|과제.*끝내고\s*싶|자살\s*예방/;
export const isCrisis = (s: string): boolean => CRISIS.test(s) && !SAFE.test(s);

const FEEL = /^(?:너무|진짜|그냥|오늘|요즘|나|아)?\s*.{0,12}(힘들|우울|불안|무서|외로|지쳤|지친|짜증|무기력|아무것도\s*(?:못|하기)|못하겠|한심|망했|답답|눈물|괴로|슬프|슬퍼)/;
/** 몸이 보내는 말. 할 일이 아니라 돌봄으로 받는다 */
const BODY = /^(?:너무|진짜|나|아|좀|계속)?\s*(?:배고프|배고파|졸리|졸려|피곤|심심|(?:머리|배|목|허리|몸)(?:가|이)?\s*(?:아프|아파))\S*$/;
const ASK = /(언제(?:까지|부터)?(?:야|지|예요|에요|인가요?|인지|임|죠)?|뭐(?:야|지|예요|에요|더라)|어떻게|얼마|(?:알아봐|찾아봐|조사해)(?:\s*(?:줘요?|주세요|줄래요?|달라고))?|되는지|있는지|가능한지|방법|\?)\s*[.!?~]*$/;
const PARK = /(사고\s*싶|살까|지를까|갖고\s*싶|결제할까|그만둘까|때려\s*치|퇴사할까|탈퇴할까|헤어질까|따질까|보내버릴까)/;
const MEMO = /(?:는|은|을|를|이|가)?\s*(.{1,20}?)(?:에|속에|안에|위에|밑에|아래에?|옆에)\s*(?:뒀|놨|놓았|두었|넣어|넣었|있어|있음|있다|보관)/;
const MEMO2 = /(비밀번호|비번|와이파이|계좌|사이즈|차\s*번호|주차|호실|생일은|번호는)/;
const HARD = /(신청|접수|제출|납부|등록|원서|신고|과제|시험|마감|월세|카드값|세금|공과금|갱신|서류)/;

export function understand(text: string, now: LT): Item[] {
  const out: Item[] = [];
  const url = URL.exec(text);
  if (url) {
    const rest = text.replace(URL, ' ').trim();
    out.push({ type: 'link', url: url[0].replace(/[),.]+$/, ''), text: rest });
    return out;
  }
  for (const line of split(text)) {
    if (MEMO.test(line) && !/야\s*(돼|해|함|됨|하|되)/.test(line)) out.push({ type: 'memo', text: line });
    else if (PARK.test(line)) out.push({ type: 'park', text: line.replace(/[.?!~]+$/, '') });
    else if (ASK.test(line) && line.length > 3) out.push({ type: 'ask', text: line });
    else if (BODY.test(line)) out.push({ type: 'feel', text: line });
    else if (FEEL.test(line) && !/까지|\d시/.test(line)) out.push({ type: 'feel', text: line });
    else {
      const p = parse(line, now);
      if (MEMO2.test(line) && !p.at && !p.due && !/찾|바꾸|확인|변경/.test(line)) {
        out.push({ type: 'memo', text: line });
        continue;
      }
      const hard = !!p.due && HARD.test(line) ? true : undefined;
      // "빨래랑 설거지"는 두 가지 일이다. 둘 다 아는 일일 때만 나눈다
      const two = p.at ? null : /^(\S.{0,14}?)(?:이랑|랑|하고|와|과|\+|&)\s+(\S.{1,16})$/.exec(p.title);
      if (two && known(two[1]) && known(two[2])) out.push({ type: 'task', ...p, title: two[1], hard }, { type: 'task', ...p, title: two[2], hard });
      else out.push({ type: 'task', ...p, hard });
    }
  }
  return out;
}

/** 이해한 것 → 실제 할 일 */
export function makeTask(x: Extract<Item, { type: 'task' }>, now: LT): Task {
  const b = breakdown(x.title, x.min);
  const steps = x.ai?.steps?.length ? x.ai.steps : b.steps;
  const min = x.min ?? x.ai?.min ?? (x.ai?.steps?.length ? steps.reduce((a, s) => a + s.min, 0) : b.min);
  const t: Task = {
    id: uid('t'), k: 'task', u: Date.now(), title: x.title.slice(0, 120), cat: (x.ai?.cat as Cat) ?? b.cat, energy: x.ai?.energy ?? b.energy,
    min: Math.max(1, Math.min(600, Math.round(min))), tiny: x.ai?.tiny ?? b.tiny, steps: toSteps(steps), moved: 0, status: 'open', born: now,
    src: x.src ?? { type: 'user' },
  };
  if (x.due) t.due = x.due;
  if (x.hard) t.hard = true;
  if (x.at) {
    t.at = x.at;
    if (!x.min) t.min = appointmentMin(x.title);
  }
  if (x.on) {
    t.due = at(x.on, 1439);
    if (x.on > dayOf(now)) t.notBefore = at(x.on, 0);
    if (x.repAt !== undefined) t.slot = { d: x.on, m: x.repAt };
  }
  if (x.rep) {
    t.rep = x.rep;
    if (x.repAt !== undefined) t.slot = { d: '', m: x.repAt };
  }
  if (x.ai?.docs?.length) t.docs = x.ai.docs;
  if (x.note) t.note = x.note;
  return t;
}

const appointmentMin = (s: string) => (/치과|병원|진료|상담|면접|회의|미팅/.test(s) ? 60 : /시험/.test(s) ? 120 : /미용|머리|커트/.test(s) ? 90 : /약속|밥|저녁|점심|모임|만나|술/.test(s) ? 120 : /약\s*먹|전화|통화/.test(s) ? 10 : 60);

/** 집 밖으로 나가야 하는 약속인가 */
export const needsTravel = (s: string): boolean => /치과|병원|진료|미용|면접|약속|모임|만나|시험|은행|관공서|주민센터|기차|공항|버스|학원|수업|헬스|필라테스|밥|술|영화/.test(s) && !/온라인|줌|화상|전화|인강/.test(s);

export const parkUntil = (now: LT): LT => add(now, 1440);
export const tomorrow = (now: LT): Day => addDays(dayOf(now), 1);
