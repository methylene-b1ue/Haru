import { WD, addDays, local, ymd } from './time'

/**
 * 한국어로 휘갈긴 메모에서 때를 알아낸다. "내일 3시 치과", "금요일까지 세금", "매일 아침 9시 약".
 * 날짜·분류·우선순위를 묻지 않기 위한 장치다. 못 알아들으면 그냥 메모로 둔다.
 */
export interface Parsed {
  text: string
  /** 정해진 시각(매듭) */
  at?: string
  /** 매일 반복되는 시각 */
  daily?: string
  /** 언제까지 */
  due?: string
}

const NUM: Record<string, number> = { 한: 1, 하나: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 }
const num = (s: string) => (/^\d+$/.test(s) ? +s : NUM[s])
const H = '(\\d{1,2}|열두|열한|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)'

function takeDate(x: string, now: Date): { x: string; d?: Date } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const tries: [RegExp, (m: RegExpMatchArray) => Date | null][] = [
    [/(\d{4})[-.\/]\s?(\d{1,2})[-.\/]\s?(\d{1,2})일?/, (m) => new Date(+m[1], +m[2] - 1, +m[3])],
    [/(\d{1,2})월\s*(\d{1,2})일/, (m) => future(+m[1], +m[2])],
    [/(?<![\d:])(\d{1,2})\/(\d{1,2})(?!\d)/, (m) => (+m[1] <= 12 && +m[2] <= 31 ? future(+m[1], +m[2]) : null)],
    [/(\d{1,2}|하루|이틀|사흘|나흘|일주일)\s*(일|주)?\s*(뒤|후)(에)?/, (m) => {
      const w = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 일주일: 7 }[m[1]]
      if (w) return addDays(today, w)
      if (!m[2]) return null
      return addDays(today, +m[1] * (m[2] === '주' ? 7 : 1))
    }],
    [/(이번\s?주|다음\s?주|담주|다다음\s?주)\s*(?:([일월화수목금토])요일|주말)?/, (m) => {
      const wk = /다다음/.test(m[1]) ? 2 : /이번/.test(m[1]) ? 0 : 1
      const wd = m[2] ? WD.indexOf(m[2]) : /주말/.test(m[0]) ? 6 : wk ? 1 : 5
      const mon = addDays(today, -((today.getDay() + 6) % 7))
      return addDays(mon, wk * 7 + ((wd + 6) % 7))
    }],
    [/글피/, () => addDays(today, 3)],
    [/내일\s?모레|모레/, () => addDays(today, 2)],
    [/내일|낼/, () => addDays(today, 1)],
    [/오늘|이따가?|있다가/, () => today],
    [/([일월화수목금토])요일/, (m) => {
      const k = (WD.indexOf(m[1]) - today.getDay() + 7) % 7
      return addDays(today, k)
    }],
    [/(?<!\d)(\d{1,2})일(?!\s*(동안|간|치|째))/, (m) => {
      const d = +m[1]
      if (d < 1 || d > 31) return null
      const c = new Date(today.getFullYear(), today.getMonth(), d)
      return c < today ? new Date(today.getFullYear(), today.getMonth() + 1, d) : c
    }],
  ]
  function future(m: number, d: number) {
    const c = new Date(today.getFullYear(), m - 1, d)
    return c < today ? new Date(today.getFullYear() + 1, m - 1, d) : c
  }
  for (const [re, f] of tries) {
    const m = x.match(re)
    if (!m) continue
    const d = f(m)
    if (d && !isNaN(+d)) return { x: x.replace(m[0], ' '), d }
  }
  return { x }
}

function takeTime(x: string, now: Date, sameDay: boolean): { x: string; h?: number; m?: number } {
  const half = '(오전|오후|아침|점심|낮|저녁|밤|새벽)?'
  const re1 = new RegExp(`${half}(?:에)?\\s*(\\d{1,2}):(\\d{2})`)
  const re2 = new RegExp(`${half}(?:에)?\\s*${H}\\s?시(?!간)\\s*(?:(\\d{1,2})\\s?분|(반))?`)
  let m = x.match(re1), h: number | undefined, mi = 0
  if (m) { h = +m[2]; mi = +m[3] }
  else if ((m = x.match(re2))) { h = num(m[2]); mi = m[4] ? 30 : m[3] ? +m[3] : 0 }
  if (!m || h === undefined || h > 24 || mi > 59) return { x }
  const w = m[1]
  if (h <= 12) {
    if (w === '오후' || w === '저녁') h = (h % 12) + 12
    else if (w === '낮' || w === '점심') h = h < 6 ? h + 12 : h
    else if (w === '밤') h = h === 12 ? 24 : h >= 6 ? h + 12 : h
    else if (w === '오전' || w === '새벽' || w === '아침') h = h === 12 ? 0 : h
    else if (h >= 1 && h <= 6) h += 12
    else if (h < 11 && /저녁|밤|술|회식|퇴근|약속|모임|영화|공연/.test(x.replace(m[0], ' '))) h += 12
    else if (sameDay && h < 12 && (h < now.getHours() || (h === now.getHours() && mi <= now.getMinutes()))) h += 12
  }
  return { x: x.replace(m[0], ' '), h, m: mi }
}

const tidy = (x: string) =>
  x.replace(/\s+/g, ' ').replace(/^\s*(까지|에|은|는|부터|,|·|-)\s*/, '').replace(/\s+(까지|에)\s+/g, ' ').replace(/\s+(까지|에)$/, '').trim()

export function parse(raw: string, now: Date): Parsed {
  const src = raw.trim()
  const until = /까지|마감/.test(src)
  const every = /매일|날마다|맨날/.test(src)
  let x = src.replace(/매일|날마다|맨날/, ' ')
  if (every) {
    const t = takeTime(x, now, false)
    if (t.h === undefined) return { text: src }
    return { text: tidy(t.x) || src, daily: `${String(t.h % 24).padStart(2, '0')}:${String(t.m).padStart(2, '0')}` }
  }
  const d = takeDate(x, now)
  const same = !d.d || ymd(d.d) === ymd(now)
  const t = takeTime(d.x, now, same)
  if (!d.d && t.h === undefined) return { text: src }
  const base = d.d ?? new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const text = tidy(t.x) || src
  if (t.h !== undefined) {
    let at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), t.h, t.m)
    if (!d.d && at <= now) at = addDays(at, 1)
    return until ? { text, due: ymd(at) } : { text, at: local(at) }
  }
  return { text, due: ymd(base) }
}

/** 한꺼번에 쏟아 낸 글을 하나씩 나눈다. */
export function splitDump(raw: string): string[] {
  return raw
    .split(/\n|(?<=[^\d\s])\s*[,，;]\s*|\s+그리고\s+|\s*[•·]\s+/)
    .map((x) => x.replace(/^[\s\-*\d.)]+(?=\D)/, (m) => (/^\s*\d{1,2}\s*$/.test(m) || /\d$/.test(m.trim()) ? m : '')).trim())
    .filter((x) => x.length > 0)
    .slice(0, 40)
}
