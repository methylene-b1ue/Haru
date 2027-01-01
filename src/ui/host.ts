import { adopt, heal, load, setMirror, settled, snapshot } from '../engine/store'
import { settle } from '../engine/merge'
import type { State } from '../engine/types'
import { saver } from './bits'

/** 앱이 놓인 자리. 스스로 서 있는 앱이면 모두 참이고, claude.ai 비공개 페이지 안이면 되는 것만 켠다. */
export const host = { place: 'device' as 'device' | 'account', sensors: true, speech: true, print: true, files: true }

interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface Doc { set(d: object): Promise<void>; delete(): Promise<void> }
interface Col { get(): Promise<{ docs: Snap[]; metadata: { fromCache: boolean } }>; doc(id: string): Doc }
interface Uses {
  db: { collection(p: string): Col }
  user: { id(): Promise<string | null> }
  downloads: { save(x: { filename: string; data: Blob }): Promise<unknown> }
}
type Claude = { use<K extends keyof Uses>(k: K): Promise<Uses[K] | null> }

/** 한 문서가 256KB를 넘지 않도록 달마다 나눈다. 바뀐 문서만 쓰고, 'core'를 맨 뒤에 쓴다. */
export function split(s: State): Map<string, object> {
  const { days, items, ...core } = s
  const out = new Map<string, object>()
  for (const i of items) { const m = 'i-' + new Date(i.created).toISOString().slice(0, 7); const d = (out.get(m) ?? { items: [] }) as { items: unknown[] }; d.items.push(i); out.set(m, d) }
  for (const k in days) { const m = 'm-' + k.slice(0, 7); const d = (out.get(m) ?? { days: {} }) as { days: Record<string, unknown> }; d.days[k] = days[k]; out.set(m, d) }
  out.set('core', core)
  return out
}
export function join(docs: { id: string; data: Record<string, unknown> }[]): State | null {
  const core = docs.find((d) => d.id === 'core')
  if (!core) return null
  return heal({ ...core.data, items: docs.filter((d) => d.id.startsWith('i-')).sort((a, b) => (a.id < b.id ? -1 : 1)).flatMap((d) => d.data.items as unknown[]), days: Object.assign({}, ...docs.filter((d) => d.id.startsWith('m-')).map((d) => d.data.days)) })
}
const later = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))])
const BASE = 'haru-synced'
const base = () => { try { return +(localStorage.getItem(BASE) ?? 0) } catch { return 0 } }

export async function start() {
  const claude = (window as unknown as { claude?: Claude }).claude
  if (!__SINGLE__ || !claude?.use) return load()
  Object.assign(host, { sensors: false, speech: false, print: false, files: false })
  saver.save = async () => false
  void claude.use('downloads').then((d) => {
    if (!d) return
    host.files = true
    saver.save = async (filename, data) => { try { await d.save({ filename, data }); return true } catch { return false } }
  })
  const link = connect(claude).catch(() => null)
  const mine = await load(false)
  // 이 기기에 기록이 없으면 다른 곳에 둔 기록이 오는지 잠깐 기다렸다가 연다
  if (!mine) await later(link, 5000)
  settled()
}

async function connect(claude: Claude) {
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')])
  const id = await user?.id()
  if (!db || !id) return
  const col = db.collection('data/users/' + id)
  const wrote = new Map<string, string>()
  let busy = false, next: State | null = null, timer: ReturnType<typeof setTimeout> | undefined
  const pull = async () => {
    const q = await col.get()
    if (q.metadata.fromCache) return false
    wrote.clear()
    const docs = q.docs.filter((d) => d.exists).map((d) => ({ id: d.id, data: d.data()! }))
    docs.forEach((d) => wrote.set(d.id, JSON.stringify(d.data)))
    const theirs = join(docs.map((d) => JSON.parse(JSON.stringify(d)) as typeof d))
    const mine = snapshot()
    const s = settle(mine.saved ? mine : null, theirs, base())
    if (s && s !== mine) adopt(s)
    return true
  }
  const push = async () => {
    if (busy || !next) return
    busy = true
    const s = next; next = null
    try {
      const docs = split(s)
      for (const [k, d] of docs) { const j = JSON.stringify(d); if (wrote.get(k) === j) continue; await col.doc(k).set(JSON.parse(j) as object); wrote.set(k, j) }
      for (const k of [...wrote.keys()]) if (!docs.has(k)) { await col.doc(k).delete(); wrote.delete(k) }
      try { localStorage.setItem(BASE, String(s.saved ?? 0)) } catch { /* 다음에 다시 맞춘다 */ }
    } catch (e) {
      // 잠깐 막힌 것이면 다시 해 보고, 쓸 수 없는 자리면 이 기기에만 둔다
      if (['unavailable', 'resource_exhausted'].includes((e as { code?: string }).code ?? 'unavailable')) { next ??= s; clearTimeout(timer); timer = setTimeout(() => { timer = undefined; void push() }, 20000) }
      else { host.place = 'device'; setMirror(null) }
    } finally { busy = false }
    if (next && !timer) void push()
  }
  // 먼저 읽고, 확실한 답을 받은 다음에만 쓴다
  for (let i = 0; !(await pull().catch(() => false)); i++) await new Promise((r) => setTimeout(r, Math.min(30000, 1500 * 2 ** i)))
  host.place = 'account'
  setMirror((s, now) => { next = s; clearTimeout(timer); timer = undefined; if (now) void push(); else timer = setTimeout(() => { timer = undefined; void push() }, 1200) })
  let seen = Date.now()
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - seen > 60000 && !next && !busy) { seen = Date.now(); void pull().catch(() => {}) } })
}
