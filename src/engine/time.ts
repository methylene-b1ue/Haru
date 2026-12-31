import type { State } from './types'

export const MIN = 60_000
export const HOUR = 3_600_000
const p2 = (n: number) => String(n).padStart(2, '0')
export const WD = ['일', '월', '화', '수', '목', '금', '토']

export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const local = (d: Date) => `${ymd(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`
export const fromLocal = (s: string) => {
  const [a, b = '00:00'] = s.split('T')
  const [y, m, d] = a.split('-').map(Number)
  const [h, i] = b.split(':').map(Number)
  return new Date(y, m - 1, d, h, i)
}
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes())

/** 하루는 자정이 아니라 새벽에 바뀐다. 새벽 세 시도 아직 오늘이다. */
export function dayKey(t: number, dayStart = 5): string {
  return ymd(new Date(t - dayStart * HOUR))
}
export const keyToDate = (k: string) => fromLocal(k)
export const shiftKey = (k: string, n: number) => ymd(addDays(keyToDate(k), n))
export const todayKey = (s: State, now: number) => dayKey(now, s.set.dayStart)

export function clock(t: number | Date): string {
  const d = new Date(t)
  const h = d.getHours(), m = d.getMinutes()
  return `${part(h)} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`
}
export function part(h: number): string {
  if (h < 5) return '새벽'
  if (h < 11) return '아침'
  if (h < 14) return '낮'
  if (h < 18) return '오후'
  if (h < 21) return '저녁'
  return '밤'
}
export function dateLabel(k: string): string {
  const d = keyToDate(k)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`
}
/** 남은 시간. 숫자보다 어림이 먼저 읽히도록 뭉뚱그린다. */
export function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / MIN))
  if (m < 1) return '곧'
  if (m < 60) return `${m}분`
  const h = Math.floor(m / 60), r = m % 60
  if (h >= 24) return `${Math.round(h / 24)}일`
  if (h >= 4 || r < 8) return `${h}시간`
  if (r > 22 && r < 38) return `${h}시간 반`
  return `${h}시간 ${Math.round(r / 5) * 5}분`
}
