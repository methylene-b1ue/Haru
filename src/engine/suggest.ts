import { AREAS, POSTURES, type Day, type Item, type Knot, type Posture, type State, type Thing } from './types'
import { LIBRARY, byId } from './library'
import { HOUR, MIN, clock, dayKey, fromLocal, keyToDate, span } from './time'
import { rng } from './rng'

export interface Suggestion { thing: Thing; level: number; why: string; tag: 'first' | 'knot' | 'med' | 'due' | 'need' | 'joy' }

/** 이만큼 꿰맸으면 충분하다고 먼저 말해 주는 선. 목표가 아니라 멈춰도 된다는 허락이다. */
export const ENOUGH: Record<1 | 2 | 3, number> = { 1: 3, 2: 5, 3: 8 }

export interface Occ { knot: Knot; at: number; leave: number; ready: number }
/** 매듭의 다음 차례와, 거꾸로 센 출발·준비 시각. 준비 시간은 1.5배로 잡는다(계획 오류 보정). */
export function occurrence(k: Knot, now: number, dayStart: number): Occ | null {
  let at: number
  if (k.daily) {
    const key = dayKey(now, dayStart)
    const [h, m] = k.at.split(':').map(Number)
    const d = keyToDate(key)
    d.setHours(h + (h < dayStart ? 24 : 0), m, 0, 0)
    if (k.done[key]) d.setDate(d.getDate() + 1)
    at = +d
  } else {
    if (Object.keys(k.done).length) return null
    at = +fromLocal(k.at)
    if (at < now - 30 * MIN) return null
  }
  const leave = at - k.travel * MIN
  return { knot: k, at, leave, ready: leave - k.prep * 1.5 * MIN }
}
export function upcoming(s: State, now: number): Occ[] {
  return s.knots.map((k) => occurrence(k, now, s.set.dayStart)).filter((x): x is Occ => !!x && x.at > now - 6 * HOUR).sort((a, b) => a.at - b.at)
}

/** 마지막으로 한 때 */
export function lastDone(s: State, id: string): number | null {
  let m: number | null = null
  for (const k in s.days) for (const p of s.days[k].pieces) if (p.thing === id && (m === null || p.at > m)) m = p.at
  return m
}

/** 이 사람이 이 일을 실제로 시작했던 크기를 기억한다. */
function learned(s: State, id: string): number | null {
  const xs: { at: number; l: number }[] = []
  for (const k in s.days) for (const p of s.days[k].pieces) if (p.thing === id && p.how === 'did' && p.level !== undefined) xs.push({ at: p.at, l: p.level })
  if (xs.length < 3) return null
  const r = xs.sort((a, b) => b.at - a.at).slice(0, 5).map((x) => x.l).sort((a, b) => a - b)
  return r[Math.floor(r.length / 2)]
}

export function pickLevel(s: State, d: Day, t: Thing): number {
  const max = t.steps.length - 1
  const base = d.posture === 'bed' ? max : d.thread === 3 ? 0 : d.thread === 2 ? 1 : d.thread === 1 ? 2 : d.posture === 'sit' ? 2 : 1
  const l = learned(s, t.id)
  const v = l === null ? base : Math.round((base + l) / 2)
  return Math.max(0, Math.min(max, v))
}

export function itemThing(i: Item): Thing {
  return { id: 'i:' + i.id, name: i.text, area: i.area, steps: i.steps, from: 'bed', gap: 1, weight: 1, item: i.id, due: i.due, win: [[8, 23]] }
}

const inWin = (t: Thing, h: number) => !t.win || t.win.some(([a, b]) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b))

function need(t: Thing, since: number | null, h: number, d: Day): string {
  switch (t.id) {
    case 'water': return since === null ? '물은 언제든 제일 쉬운 시작이에요.' : '물 마신 지 좀 됐어요.'
    case 'meal':
      if (!d.pieces.some((p) => p.thing === 'meal')) return h >= 14 ? '오늘 먹은 기록이 아직 없어요. 뭐라도 괜찮아요.' : '배가 고프지 않아도 몸은 연료가 필요해요.'
      return '마지막으로 먹은 지 다섯 시간이 넘었어요.'
    case 'light': return h < 12 ? '깬 뒤에 보는 빛이 몸시계를 맞춰 줘요.' : '해가 있을 때 잠깐이면 돼요.'
    case 'teeth': return h >= 20 ? '자기 전에 이것만 해 두면 내일이 편해요.' : '입안이 개운해지면 다음이 쉬워져요.'
    case 'clothes': return '옷이 바뀌면 하루도 조금 바뀌어요.'
    case 'dump': return '머리에 들고 있으면 무거워요. 내려놓아요.'
    case 'nap': return '쉬는 것도 한 조각이에요.'
  }
  if (t.area === 'joy') return '해야 할 일 말고, 하고 싶은 일도 한 조각.'
  if (t.area === 'people') return '짧아도 닿으면 돼요.'
  if (t.area === 'home') return '다 안 해도 돼요. 한 만큼 편해져요.'
  if (t.area === 'move') return '몸이 먼저 움직이면 기분이 따라올 때가 많아요.'
  if (t.area === 'wash') return '제일 작은 만큼만 해도 돼요.'
  return '지금 하면 머리에서 하나가 빠져요.'
}

/** 지금 할 만한 일을 순서대로. 화면에는 언제나 맨 위 하나만 보여 준다. */
export function suggest(s: State, now: number): Suggestion[] {
  const key = dayKey(now, s.set.dayStart)
  const d: Day = s.days[key] ?? { key, opened: now, last: now, thread: null, posture: null, pieces: [], skips: {} }
  const hr = new Date(now).getHours() + new Date(now).getMinutes() / 60
  const h = hr < s.set.dayStart ? hr + 24 : hr
  const here = POSTURES.indexOf(d.posture ?? 'sit')
  const low = d.thread === 1 || d.posture === 'bed' || !!d.rest
  const recent = d.pieces.slice(-3)
  const out: (Suggestion & { score: number })[] = []

  const add = (thing: Thing, score: number, why: string, tag: Suggestion['tag'], level = pickLevel(s, d, thing)) => {
    const sk = d.skips[thing.id] ?? 0
    const j = rng(`${key}:${thing.id}:${d.pieces.length}`)()
    out.push({ thing, level, why, tag, score: score * 0.3 ** sk * (0.93 + j * 0.14) })
  }

  // 약 매듭: 시각이 되면 가장 먼저. 네 시간이 지나면 권하지 않는다(늦게 먹어도 되는지는 약마다 다르다).
  for (const k of s.knots) {
    if (k.kind !== 'med' || k.done[key]) continue
    const o = occurrence(k, now, s.set.dayStart)
    if (!o) continue
    if (now >= o.at - 15 * MIN && now <= o.at + 4 * HOUR)
      add({ id: 'med:' + k.id, name: k.title, area: 'med', from: 'bed', gap: 20, weight: 1, steps: [{ t: `${k.title} 먹기`, m: 1 }, { t: '약통을 눈앞에 두기', m: 0.3 }] }, 6,
        now >= o.at ? `${clock(o.at)}에 먹기로 한 약이에요.` : `곧 ${clock(o.at)}, 약 먹을 때예요.`, 'med', 0)
  }

  if (d.first && !d.pieces.length) {
    const base = d.first.thing ? byId.get(d.first.thing) : undefined
    const t: Thing = base ?? { id: 'first', name: d.first.text, area: 'up', from: 'bed', gap: 24, weight: 1, steps: [{ t: d.first.text, m: 2 }] }
    add({ ...t, steps: [{ t: d.first.text, m: t.steps[Math.min(1, t.steps.length - 1)].m }, ...t.steps.slice(-2).filter((x) => x.t !== d.first!.text)] }, 5, '어젯밤의 내가 부탁해 둔 일이에요.', 'first', 0)
  }

  for (const t of LIBRARY) {
    if (s.set.hidden.includes(t.id) || (d.first?.thing === t.id && !d.pieces.length)) continue
    const last = lastDone(s, t.id)
    const since = last === null ? null : (now - last) / HOUR
    const ratio = since === null ? 1 : since / t.gap
    if (ratio < 0.85) continue
    let v = t.weight * Math.min(1.5, ratio)
    if (!inWin(t, h)) v *= 0.12
    const far = POSTURES.indexOf(t.from) - here
    if (far > 0) v *= d.posture === 'bed' ? 0.18 ** far : 0.6
    if (low) v *= ['eat', 'light', 'up', 'wash', 'joy', 'rest'].includes(t.area) ? 1.15 : 0.55
    if (d.rest && ['home', 'admin', 'people'].includes(t.area)) v *= 0.2
    if (t.id !== 'meal' && recent.some((p) => p.area === t.area)) v *= 0.55
    if (t.id === 'meal' && h >= 13 && h < 23 && !d.pieces.some((p) => p.thing === 'meal')) v *= 1.3
    if (t.area === 'joy' && d.pieces.length >= 2 && !d.pieces.some((p) => p.area === 'joy')) v *= 1.5
    add(t, v, need(t, last, h, d), t.area === 'joy' ? 'joy' : 'need')
  }

  for (const i of s.items) {
    if (i.done || i.drawer) continue
    const t = itemThing(i)
    let v = 0.95
    let why = '바구니에 넣어 둔 일이에요.'
    let tag: Suggestion['tag'] = 'need'
    if (i.due) {
      const days = Math.round((+keyToDate(i.due) - +keyToDate(key)) / (24 * HOUR))
      v = days <= 0 ? 2.1 : days === 1 ? 1.7 : days <= 3 ? 1.25 : 0.7
      why = days < 0 ? '날짜가 지났지만 지금 해도 의미가 있어요.' : days === 0 ? '오늘까지예요.' : days === 1 ? '내일까지예요.' : `${days}일 남았어요.`
      if (days <= 3) tag = 'due'
    }
    if (!inWin(t, h)) v *= 0.12
    if (low) v *= 0.6
    if (d.rest) v *= 0.3
    if (recent.some((p) => p.area === t.area)) v *= 0.8
    add(t, v, why, tag)
  }
  return out.sort((a, b) => b.score - a.score)
}

/** 지금 나갈 준비를 시작해야 하는 약속 */
export function leaving(s: State, now: number): Occ | null {
  return upcoming(s, now).find((o) => o.knot.kind === 'appt' && now >= o.ready - 5 * MIN && now < o.at + 10 * MIN) ?? null
}

export const nextStand = (p: Posture | null) => (p === 'bed' ? 'bed' : p === 'sit' ? 'sit' : 'stand')
export const areaName = (t: Thing) => AREAS[t.area].name
export const leftText = (o: Occ, now: number) => span(o.at - now)
