import { useSyncExternalStore } from 'react'
import type { Active, Area, Day, Item, Knot, Piece, Posture, Settings, State, Thing } from './types'
import { foldText } from './fold'
import { parse, splitDump } from './parse'
import { HOUR, MIN, dayKey } from './time'
import { idbGet, idbSet } from './persist'

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const DEFAULTS: Settings = { sound: true, haptic: true, calm: false, big: false, dayStart: 5, lat: 37.57, lon: 126.98, hidden: [], push: false, asked: {} }
export const blank = (now = Date.now()): State => ({
  v: 1, created: now, days: {}, items: [], knots: [], notes: [], phq: [], kind: [], active: null, safety: null, set: { ...DEFAULTS },
})

let state: State = blank()
let ready = false
const subs = new Set<() => void>()
const past: State[] = []
let timer: ReturnType<typeof setTimeout> | undefined
/** 사람이 마지막으로 무언가를 바꾼 때. 앱을 열기만 한 것은 치지 않는다. */
let acted = 0
/** 기기 밖에도 사본을 둘 때 끼운다(비공개 페이지). 기본은 없음. */
let mirror: ((s: State, now: boolean) => void) | null = null
export const setMirror = (f: typeof mirror) => { mirror = f; if (ready) save() }

function save() {
  clearTimeout(timer)
  timer = setTimeout(flush, 120)
}
export const snapshot = (): State => ({ ...state, saved: acted || undefined })
export function flush() {
  clearTimeout(timer)
  if (!ready) return
  const snap = snapshot()
  void idbSet('state', snap)
  try { localStorage.setItem('haru', JSON.stringify(snap)) } catch { /* 저장 공간이 없으면 IndexedDB만 쓴다 */ }
  mirror?.(snap, document.hidden)
}
/** 저장된 값이 예전 모양이거나 일부가 비어 있어도 열리게 한다. */
export function heal(x: unknown): State | null {
  if (!x || typeof x !== 'object' || !('days' in x)) return null
  const s = x as Partial<State>
  const b = blank(s.created)
  const out: State = { ...b, ...s, v: 1, set: { ...b.set, ...(s.set ?? {}) } } as State
  for (const k of ['items', 'knots', 'notes', 'phq', 'kind'] as const) if (!Array.isArray(out[k])) (out[k] as unknown[]) = []
  if (!out.days || typeof out.days !== 'object') out.days = {}
  for (const k in out.days) { const d = out.days[k]; d.pieces ??= []; d.skips ??= {} }
  return out
}

export async function load(open = true): Promise<State | null> {
  // 급히 닫으면 두 저장소가 어긋날 수 있다. 가장 나중에 저장된 것을 연다.
  const all: (State | null)[] = []
  try { all.push(heal(await idbGet('state'))) } catch { /* 다른 저장소를 본다 */ }
  all.push(local())
  const got = all.filter((x): x is State => !!x).sort((a, b) => when(b) - when(a))[0]
  if (got) { state = got; acted = got.saved ?? 0 }
  if (open) settled()
  return got ?? null
}
export function settled() { ready = true; subs.forEach((f) => f()) }
/** 다른 곳에서 온 기록으로 바꾼다. */
export function adopt(s: State) { state = s; acted = s.saved ?? 0; past.length = 0; subs.forEach((f) => f()); if (ready) save() }
const when = (s: State) => s.saved ?? Math.max(s.created, ...Object.values(s.days).map((d) => d.last))
function local(): State | null { try { return heal(JSON.parse(localStorage.getItem('haru') ?? 'null')) } catch { return null } }
/** 다른 탭에서 바뀐 것이 있으면 따라간다. 두 탭이 서로의 기록을 덮어쓰지 않도록. */
export function catchUp() {
  if (!ready) return
  const l = local()
  if (l && (l.saved ?? 0) > acted) { acted = l.saved ?? 0; state = l; subs.forEach((f) => f()) }
}

export const get = () => state
export const isReady = () => ready
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const useHaru = () => useSyncExternalStore(sub, get)
export const useReady = () => useSyncExternalStore(sub, isReady)

function mut(f: (s: State) => void, undoable = false, quiet = false) {
  const next = structuredClone(state)
  if (!quiet) acted = Date.now()
  f(next)
  if (undoable) { past.push(state); if (past.length > 12) past.shift() }
  state = next
  subs.forEach((g) => g())
  save()
}
export function undo(): boolean {
  const p = past.pop()
  if (!p) return false
  state = p
  acted = Date.now()
  subs.forEach((g) => g())
  save()
  return true
}
export function replaceAll(s: State) { past.push(state); state = s; acted = Date.now(); subs.forEach((g) => g()); save() }

/* ── 하루 ─────────────────────────────── */
const today = (s: State, now: number): Day => {
  const key = dayKey(now, s.set.dayStart)
  return (s.days[key] ??= { key, opened: now, last: now, thread: null, posture: null, pieces: [], skips: {} })
}
export const peekToday = (s: State, now: number): Day | undefined => s.days[dayKey(now, s.set.dayStart)]

export function openDay(now: number) {
  mut((s) => {
    const fresh = !peekToday(s, now)
    const d = today(s, now)
    d.last = now
    if (!fresh) return
    // 전날 밤에 정해 둔 첫 조각을 가져온다(며칠 비었어도 마지막에 정한 것을 쓴다)
    const prev = Object.keys(s.days).filter((k) => k < d.key).sort().pop()
    const pf = prev ? (s.days[prev] as Day & { next?: Day['first'] }).next : undefined
    if (pf) d.first = pf
    // 2주 넘게 손대지 않은 일은 서랍에 넣는다. 날짜가 있는 일은 남긴다.
    for (const i of s.items) if (!i.done && !i.drawer && now - i.touched > 14 * 24 * HOUR && (!i.due || i.due < d.key)) i.drawer = true
    if (s.active && now - s.active.started > 8 * HOUR) s.active = null
  }, false, true)
}
export const setPosture = (now: number, p: Posture) => mut((s) => { const d = today(s, now); d.posture = p; d.last = now })
export const setThread = (now: number, t: 1 | 2 | 3) => mut((s) => { const d = today(s, now); d.thread = t; d.last = now })
export const setRest = (now: number, on: boolean) => mut((s) => { const d = today(s, now); d.rest = on; d.last = now }, true)
export const skip = (now: number, id: string) => mut((s) => { const d = today(s, now); d.skips[id] = (d.skips[id] ?? 0) + 1; d.last = now })

export function addPiece(now: number, p: Omit<Piece, 'id' | 'at'> & { at?: number }): string {
  const id = uid()
  mut((s) => {
    const at = p.at ?? now
    const d = today(s, at)
    d.pieces.push({ ...p, id, at })
    d.last = Math.max(d.last, at)
    if (p.thing.startsWith('med:')) { const k = s.knots.find((x) => 'med:' + x.id === p.thing); if (k) k.done[d.key] = at }
    if (p.thing.startsWith('i:')) { const i = s.items.find((x) => 'i:' + x.id === p.thing); if (i) { i.touched = at; if (p.how === 'did' && p.level === 0) i.done = at } }
  }, true)
  return id
}
export const removePiece = (key: string, id: string) => mut((s) => {
  const d = s.days[key]
  const p = d?.pieces.find((x) => x.id === id)
  if (!p) return
  d.pieces = d.pieces.filter((x) => x.id !== id)
  if (p.thing.startsWith('med:')) { const k = s.knots.find((x) => 'med:' + x.id === p.thing); if (k) delete k.done[key] }
}, true)
export const closeDay = (now: number, next: Day['first'] | undefined, note: string) => mut((s) => {
  const d = today(s, now) as Day & { next?: Day['first'] }
  d.closed = now; d.last = now
  if (note.trim()) d.note = note.trim()
  if (next) d.next = next
})
export const reopenDay = (now: number) => mut((s) => { delete today(s, now).closed })

/* ── 하는 중 ───────────────────────────── */
export const begin = (now: number, thing: Thing, level: number, mode: Active['mode'] = 'plain') => mut((s) => {
  s.active = { thing, level, started: now, mins: thing.steps[level].m, mode }
  today(s, now).last = now
})
export const setMode = (mode: Active['mode']) => mut((s) => { if (s.active) s.active.mode = mode })
export const refold = (level: number) => mut((s) => { if (s.active) { s.active.level = level; s.active.mins = s.active.thing.steps[level].m } })
export const extend = (m: number) => mut((s) => { if (s.active) s.active.mins += m })
export const dropActive = () => mut((s) => { s.active = null })
/** 끝내기. 다 하지 않았어도 한 만큼 조각이 된다. */
export function finish(now: number, how: 'did' | 'bit'): string | null {
  const a = state.active
  if (!a) return null
  const mins = (now - a.started) / MIN
  const id = addPiece(now, {
    thing: a.thing.id, area: a.thing.area, label: a.thing.steps[a.level].t, level: a.level, of: a.thing.steps.length,
    mins: Math.round(mins * 10) / 10, est: a.mins, how,
  })
  mut((s) => { s.active = null })
  return id
}

/* ── 바구니와 매듭 ─────────────────────── */
export interface Caught { kind: 'item' | 'knot'; id: string; text: string; at?: string; due?: string; daily?: boolean }
export function capture(raw: string, now: number): Caught[] {
  const got: Caught[] = []
  mut((s) => {
    for (const line of splitDump(raw)) {
      const p = parse(line, new Date(now))
      const id = uid()
      if (p.at || p.daily) {
        const med = /약|복용|영양제|비타민/.test(p.text) && !/약속|예약|약국/.test(p.text)
        const out = !p.daily && !med && !/전화|통화|온라인|줌|zoom|회의|마감/i.test(p.text)
        s.knots.push({ id, title: med ? p.text.replace(/\s*(먹기|복용(하기)?|챙기기)$/, '') || '약' : p.text, at: p.daily ?? p.at!, daily: !!p.daily, kind: med ? 'med' : p.daily ? 'etc' : 'appt', travel: out ? 30 : 0, prep: out ? 30 : 5, done: {} })
        got.push({ kind: 'knot', id, text: p.text, at: p.daily ?? p.at, daily: !!p.daily })
      } else {
        const f = foldText(p.text)
        s.items.push({ id, text: p.text, area: f.area, steps: f.steps, created: now, touched: now, due: p.due })
        got.push({ kind: 'item', id, text: p.text, due: p.due })
      }
    }
  }, true)
  return got
}
export const editItem = (id: string, f: Partial<Item>) => mut((s) => { const i = s.items.find((x) => x.id === id); if (i) Object.assign(i, f, { touched: Date.now() }) })
export const removeItem = (id: string) => mut((s) => { s.items = s.items.filter((x) => x.id !== id) }, true)
export const saveKnot = (k: Knot) => mut((s) => { const i = s.knots.findIndex((x) => x.id === k.id); i < 0 ? s.knots.push(k) : (s.knots[i] = k) }, true)
export const removeKnot = (id: string) => mut((s) => { s.knots = s.knots.filter((x) => x.id !== id) }, true)
export const doneKnot = (id: string, now: number) => mut((s) => { const k = s.knots.find((x) => x.id === id); if (k) k.done[dayKey(now, s.set.dayStart)] = now }, true)

/* ── 마음, 진료, 설정 ──────────────────── */
export const addNote = (text: string, now: number) => mut((s) => { s.notes.push({ id: uid(), at: now, text }) })
export const removeNote = (id: string) => mut((s) => { s.notes = s.notes.filter((n) => n.id !== id) }, true)
export const addPhq = (answers: number[], now: number) => mut((s) => { s.phq.push({ at: now, answers }) })
export const addKind = (voice: string, reply: string, now: number) => mut((s) => { s.kind.push({ id: uid(), at: now, voice, reply }) })
export const setSafety = (x: State['safety']) => mut((s) => { s.safety = x })
export const setSet = (x: Partial<Settings>) => mut((s) => { Object.assign(s.set, x) })
export const asked = (k: string, now: number) => mut((s) => { s.set.asked[k] = now })
export const wipe = () => { past.length = 0; state = blank(); acted = Date.now(); try { localStorage.removeItem('haru-draft') } catch { /* 없으면 그만이다 */ } subs.forEach((f) => f()); flush() }
export const areaOf = (t: Thing): Area => t.area
