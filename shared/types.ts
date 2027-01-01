/** 현지 벽시계 시각 'YYYY-MM-DDTHH:mm' */
export type LT = string;
/** 'YYYY-MM-DD' */
export type Day = string;

export type Cat = 'home' | 'body' | 'work' | 'study' | 'admin' | 'people' | 'money' | 'joy';
export type Size = 'tiny' | 'base';
/** 아침에 고르는 마음 날씨. 오늘 담을 양을 정한다. */
export type Sky = 'clear' | 'cloud' | 'grey' | 'rain' | 'fog';

interface Base {
  id: string;
  /** 마지막 수정 (epoch ms) — 동기화 시 늦게 쓴 쪽이 이긴다 */
  u: number;
  del?: 1;
}

export interface Step {
  id: string;
  t: string;
  min: number;
  done?: LT;
}

export interface Repeat {
  /** 0=일 … 6=토. 비어 있으면 매일 */
  days?: number[];
  /** 매월 n일 */
  dom?: number;
  /** n주에 한 번. from이 든 주부터 센다 */
  every?: number;
  from?: Day;
}

export interface Source {
  type: 'user' | 'watch' | 'civic' | 'research' | 'ai';
  url?: string;
  name?: string;
  quote?: string;
}

export interface Task extends Base {
  k: 'task';
  title: string;
  cat: Cat;
  /** 필요한 기운 1(누워서도) ~ 3(각오 필요) */
  energy: 1 | 2 | 3;
  min: number;
  /** 가장 작은 첫 동작 */
  tiny: { t: string; min: number };
  steps: Step[];
  due?: LT;
  /** 넘기면 돈·자격을 잃는 진짜 마감 */
  hard?: boolean;
  /** 시각이 정해진 약속 */
  at?: LT;
  travel?: number;
  place?: string;
  rep?: Repeat;
  /** 반복 일정의 마지막 완료일 */
  lastDone?: Day;
  /** 만약-그러면: "~하고 나면" */
  cue?: string;
  /** 사용자가 직접 고른 자리 */
  slot?: { d: Day; m: number };
  /** 이 시각 전에는 꺼내지 않는다 */
  notBefore?: LT;
  /** 미뤄진 횟수 (벌점이 아니라 '더 작게'의 신호) */
  moved: number;
  status: 'open' | 'done' | 'gone';
  doneAt?: LT;
  note?: string;
  /** 준비물 */
  docs?: string[];
  src?: Source;
  /** 흐름 책갈피 */
  mark?: { t: string; at: LT };
  /** 전송용 초안 */
  draft?: string;
  born: LT;
  size?: Size;
}

export type EvType = 'done' | 'part' | 'start' | 'care' | 'rest' | 'stuck' | 'gone';
export interface Ev {
  /** 되돌리기에 쓰는 고유값 */
  i?: string;
  t: LT;
  type: EvType;
  id?: string;
  title?: string;
  cat?: Cat;
  /** 실제 걸린 분 */
  min?: number;
  /** 예상했던 분 (보정 전) */
  est?: number;
  size?: Size;
  /** 막힘 이유 등 */
  why?: string;
}

export interface DayLog extends Base {
  k: 'day';
  date: Day;
  sky?: Sky;
  skyAt?: LT;
  ev: Ev[];
  /** 되돌린 사건의 i. 합칠 때 다른 기기에서 되살아나지 않게 한다 */
  cut?: string[];
  closed?: LT;
  line?: string;
  seen?: LT;
}

export interface Watch extends Base {
  k: 'watch';
  url: string;
  name: string;
  /** page: 공지 게시판, ics: 캘린더 */
  type: 'page' | 'ics';
  /** 관심 낱말 (비면 프로필로 판단) */
  words: string[];
  seen: string[];
  checked?: LT;
  ok?: boolean;
  err?: string;
  count?: number;
  /** ics로 가져온 일정 */
  events?: { uid: string; title: string; at: LT; min: number; place?: string }[];
}

export interface Finding extends Base {
  k: 'find';
  title: string;
  why: string;
  due?: LT;
  start?: LT;
  /** 예년 기준 추정이면 true */
  guess?: boolean;
  hard?: boolean;
  steps: { t: string; min: number }[];
  docs: string[];
  url?: string;
  from: string;
  quote?: string;
  state: 'new' | 'kept' | 'dropped';
  at: LT;
  cat: Cat;
  key?: string;
  links?: { url: string; title: string }[];
}

export interface Parked extends Base {
  k: 'park';
  text: string;
  until: LT;
  state: 'wait' | 'yes' | 'no';
}

export interface Memo extends Base {
  k: 'memo';
  text: string;
  at: LT;
}

export interface Med {
  id: string;
  name: string;
  /** 'HH:mm' */
  time: string;
}

export interface Profile extends Base {
  k: 'me';
  name: string;
  tz: string;
  /** 분 (자정 기준). sleep이 wake보다 작으면 다음날 새벽 */
  wake: number;
  sleep: number;
  roles: Role[];
  hard: Hardship[];
  birthYear?: number;
  words: string[];
  meds: Med[];
  care: { water: boolean; meal: boolean; wash: boolean; move: boolean };
  /** 하루 알림 상한 (약속·약·진짜 마감은 제외) */
  budget: number;
  nudges: boolean;
  tone: 'warm' | 'short';
  /** 지금까지 권한 civic 항목 키 */
  civicSeen: string[];
  sound: boolean;
  theme: 'auto' | 'light' | 'dark';
  onboarded?: LT;
}

export interface Live extends Base {
  k: 'live';
  /** ms: 초 단위로 해를 움직이기 위한 시작 시각 */
  focus?: { id: string; title: string; start: LT; ms?: number; plan: number; size: Size } | null;
}

export type Role =
  | 'student' | 'worker' | 'freelance' | 'jobless' | 'renter' | 'home' | 'car' | 'parent' | 'license' | 'passport';
export type Hardship =
  | 'start' | 'time' | 'forget' | 'energy' | 'overwhelm' | 'sleep' | 'admin' | 'impulse' | 'reply' | 'home';

export type Entity = Task | DayLog | Watch | Finding | Parked | Memo | Profile | Live;

export interface State {
  me: Profile;
  live: Live;
  tasks: Task[];
  days: Record<Day, DayLog>;
  watches: Watch[];
  finds: Finding[];
  parks: Parked[];
  memos: Memo[];
}

export interface Block {
  kind: 'task' | 'event' | 'travel' | 'prep' | 'calendar';
  id: string;
  title: string;
  start: LT;
  end: LT;
  min: number;
  size?: Size;
  cat: Cat;
  pinned?: boolean;
}

export interface Plan {
  date: Day;
  blocks: Block[];
  /** 지금 이거 하나 */
  one?: { id: string; size: Size; reason: string };
  /** 순서대로 권할 후보 */
  queue: string[];
  /** 깨어 있는 남은 분 */
  awake: number;
  /** 약속을 뺀 남은 분 */
  free: number;
  /** 오늘 담은 분 */
  used: number;
  /** 오늘은 꺼내지 않고 하루가 들고 있는 일 */
  held: string[];
}
