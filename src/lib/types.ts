export type Kind = 'body' | 'home' | 'work' | 'errand' | 'people' | 'move' | 'mind' | 'rest';
export type Size = 's' | 'm' | 'l';
export type Energy = 0 | 1 | 2 | 3; // 바닥, 낮음, 보통, 좋음

export interface Cut {
  title: string;
  min: number;
  steps: string[];
}
export type Cuts = Record<Size, Cut>;

export interface Task {
  id: string;
  title: string;
  kind: Kind;
  cuts: Cuts;
  status: 'bag' | 'today' | 'done' | 'let-go';
  createdAt: number;
  /** 'today'로 꺼낸 날짜. 하루가 바뀌면 조용히 보따리로 돌아간다 */
  day?: string;
  due?: string; // YYYY-MM-DD
  dueTime?: string; // HH:MM
  cue?: string; // "커피 내리고 나면"
}

export interface PrepStep {
  title: string;
  min: number;
  /** 시간이 모자라면 건너뛰어도 되는 것 */
  skippable?: boolean;
  done?: boolean;
  skipped?: boolean;
}

export interface Appt {
  id: string;
  title: string;
  at: number;
  out: boolean;
  place?: string;
  travelMin: number;
  prep: PrepStep[];
  pocket: string[];
  pocketDone?: string[];
  state: 'waiting' | 'preparing' | 'travelling' | 'arrived' | 'cancelled';
  prepStartedAt?: number;
  leftAt?: number;
  arrivedAt?: number;
  note?: string;
}

export type Anchor = 'wake' | 'morning' | 'noon' | 'evening' | 'bed' | 'time';

export interface Rhythm {
  id: string;
  title: string;
  kind: Kind;
  anchor: Anchor;
  time?: string; // anchor === 'time'
  days: number[]; // 0=일
  med?: boolean;
  cuts: Cuts;
  cue?: string;
  paused?: boolean;
}

export interface Piece {
  id: string;
  title: string;
  kind: Kind;
  min: number;
  at: number;
  size: Size;
  src?: string; // task / rhythm / appt / basic id
}

export interface Day {
  date: string;
  energy?: Energy;
  mood?: number; // 0..4
  sleep?: number; // hours
  pieces: Piece[];
  note?: string;
  closedAt?: number;
  hard?: string[]; // 그날 힘들었던 것 (못 하겠어요에서 고른 상태)
}

export interface Settings {
  onboarded: boolean;
  struggles: string[];
  wake: string; // HH:MM 실제로 일어나는 시간
  bed: string;
  dayStart: number; // 하루가 바뀌는 시각
  theme: 'sky' | 'light' | 'dark';
  sound: boolean;
  haptic: boolean;
  motion: 'auto' | 'less';
  text: 'm' | 'l' | 'xl';
  notify: boolean;
  pocket: string[];
  prep: PrepStep[];
  doctorNotes: { id: string; text: string; at: number }[];
  nextVisit?: string;
}

/** 걸릴 줄 알았던 시간과 실제로 걸린 시간 */
export interface Lap {
  kind: Kind | 'prep' | 'travel';
  guess: number;
  actual: number;
  at: number;
}

export interface Running {
  key: string; // task:id, rhythm:id, basic:id, free
  title: string;
  kind: Kind;
  size: Size;
  cut: Cut;
  step: number;
  startedAt: number;
  /** 화면을 마지막으로 본 시각. 딴 길로 샜다 돌아오면 이걸로 안다 */
  seenAt: number;
}
