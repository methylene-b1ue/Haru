import type { Dye } from './dyes'

/** 삶의 영역. 영역마다 물감이 하나씩 있다. */
export type Area = 'eat' | 'wash' | 'med' | 'light' | 'move' | 'home' | 'admin' | 'work' | 'people' | 'joy' | 'rest' | 'mind' | 'up' | 'sleep'

export const AREAS: Record<Area, { name: string; dye: Dye }> = {
  eat: { name: '먹기', dye: 'gam' },
  wash: { name: '씻기', dye: 'ok' },
  med: { name: '약', dye: 'somok' },
  light: { name: '바깥과 빛', dye: 'chija' },
  move: { name: '움직이기', dye: 'ssuk' },
  home: { name: '집', dye: 'jjok' },
  admin: { name: '처리할 일', dye: 'podo' },
  work: { name: '일과 공부', dye: 'jjok' },
  people: { name: '사람', dye: 'honghwa' },
  joy: { name: '좋아하는 것', dye: 'honghwa' },
  rest: { name: '쉬기', dye: 'mosi' },
  mind: { name: '마음', dye: 'podo' },
  up: { name: '몸 일으키기', dye: 'chija' },
  sleep: { name: '잠', dye: 'podo' },
}

/** 몸의 자세. 기분을 1–10으로 묻는 대신 지금 몸이 어디 있는지 묻는다. */
export type Posture = 'bed' | 'sit' | 'stand' | 'out'
export const POSTURES: Posture[] = ['bed', 'sit', 'stand', 'out']

/** 접힌 정도별 할 일. m은 분. */
export interface Step { t: string; m: number }

export interface Thing {
  id: string
  name: string
  area: Area
  /** 큰 것부터 작은 것으로. 어느 단계든 그 자체로 도움이 되는 일이어야 한다. */
  steps: Step[]
  /** 가장 작게 접었을 때 필요한 자세 */
  from: Posture
  /** 이만큼 지나면 다시 떠올린다(시간) */
  gap: number
  /** 잘 맞는 시간대 */
  win?: [number, number][]
  /** 1이 보통 */
  weight: number
  /** 직접 넣은 일이면 바구니 id */
  item?: string
  due?: string
}

export interface Piece {
  id: string
  at: number
  thing: string
  area: Area
  label: string
  /** 접은 횟수와 전체 단계 수 */
  level?: number
  of?: number
  /** 실제로 걸린 분과 예상한 분 */
  mins?: number
  est?: number
  /** did 하고 나서, already 이미 한 일을 떠올려서, bit 하다가 멈춘 만큼 */
  how: 'did' | 'already' | 'bit'
}

export interface Day {
  key: string
  opened: number
  last: number
  /** 오늘 쓸 수 있는 실의 길이. 1 짧게 … 3 길게 */
  thread: 1 | 2 | 3 | null
  posture: Posture | null
  pieces: Piece[]
  rest?: boolean
  closed?: number
  /** 전날 밤에 정해 둔 첫 조각 */
  first?: { text: string; thing?: string }
  /** 밤에 남긴 한 줄 */
  note?: string
  skips: Record<string, number>
}

export interface Item {
  id: string
  text: string
  area: Area
  steps: Step[]
  created: number
  due?: string
  done?: number
  /** 오래 손대지 않은 일은 서랍으로 들어간다. 밀린 일 더미를 만들지 않는다. */
  drawer?: boolean
  touched: number
}

export interface Knot {
  id: string
  title: string
  /** 한 번이면 'YYYY-MM-DDTHH:mm', 매일이면 'HH:mm' */
  at: string
  daily: boolean
  kind: 'appt' | 'med' | 'etc'
  /** 가는 데 걸리는 분과 준비하는 분 */
  travel: number
  prep: number
  /** 매일 매듭: 완료한 날 / 한 번짜리: 완료 시각 */
  done: Record<string, number>
}

export interface VisitNote { id: string; at: number; text: string }
export interface Phq { at: number; answers: number[] }
export interface Kind { id: string; at: number; voice: string; reply: string }

export interface Active {
  thing: Thing
  level: number
  started: number
  mins: number
  mode: 'plain' | 'together'
  /** 몸 일으키기처럼 단계가 이어지는 경우 */
  paused?: number
}

export interface Settings {
  sound: boolean
  haptic: boolean
  calm: boolean
  big: boolean
  dayStart: number
  lat: number
  lon: number
  hidden: string[]
  push: boolean
  asked: Record<string, number>
}

export interface Safety { signs: string; calm: string; people: string; reason: string }

export interface State {
  /** 사람이 마지막으로 바꾼 때. 사본이 여럿일 때 최신을 고른다 */
  saved?: number
  v: 1
  created: number
  days: Record<string, Day>
  items: Item[]
  knots: Knot[]
  notes: VisitNote[]
  phq: Phq[]
  kind: Kind[]
  active: Active | null
  safety: Safety | null
  set: Settings
}
