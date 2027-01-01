import type { Day, State } from './types'

const byId = <T extends { id: string }>(a: T[], b: T[]) => { const has = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => !has.has(x.id))] }
const byAt = <T extends { at: number }>(a: T[], b: T[]) => { const has = new Set(a.map((x) => x.at)); return [...a, ...b.filter((x) => !has.has(x.at))].sort((x, y) => x.at - y.at) }
function day(a: Day, b: Day): Day {
  const [n, o] = a.last >= b.last ? [a, b] : [b, a]
  return { ...o, ...n, opened: Math.min(a.opened, b.opened), thread: n.thread ?? o.thread, posture: n.posture ?? o.posture, note: n.note ?? o.note, first: n.first ?? o.first, pieces: byId(n.pieces, o.pieces).sort((x, y) => x.at - y.at), skips: { ...o.skips, ...n.skips } }
}
/** 두 기기에서 따로 적은 기록을 합친다. 한쪽에만 있는 조각을 버리지 않는다. */
export function merge(a: State, b: State): State {
  const [n, o] = (a.saved ?? 0) >= (b.saved ?? 0) ? [a, b] : [b, a]
  const days: State['days'] = { ...o.days }
  for (const k in n.days) days[k] = o.days[k] ? day(n.days[k], o.days[k]) : n.days[k]
  return {
    ...n, created: Math.min(n.created, o.created), days,
    items: byId(n.items, o.items),
    knots: byId(n.knots, o.knots).map((k) => { const x = o.knots.find((y) => y.id === k.id); return x ? { ...k, done: { ...x.done, ...k.done } } : k }),
    notes: byId(n.notes, o.notes), kind: byId(n.kind, o.kind), phq: byAt(n.phq, o.phq), safety: n.safety ?? o.safety,
  }
}
/** 마지막으로 맞춘 때(base) 뒤에 어느 쪽이 바뀌었는지 보고 고른다. 한쪽만 바뀌었으면 그쪽을 그대로 쓴다(지운 것이 되살아나지 않게). */
export function settle(mine: State | null, theirs: State | null, base: number): State | null {
  if (!mine || !theirs) return mine ?? theirs
  if ((theirs.saved ?? 0) <= base) return mine
  if ((mine.saved ?? 0) <= base) return theirs
  return merge(mine, theirs)
}
