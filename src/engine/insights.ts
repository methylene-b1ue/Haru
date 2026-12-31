import type { Piece, State } from './types'
import { byId } from './library'
import { keyToDate, part } from './time'
import { josa } from './korean'

export interface Insight { id: string; title: string; body: string; basis: string }

const name = (s: State, p: Piece) => byId.get(p.thing)?.name ?? (p.thing.startsWith('i:') ? s.items.find((i) => 'i:' + i.id === p.thing)?.text : undefined) ?? p.label
const top = <T,>(xs: T[]): [T, number] | null => {
  const m = new Map<T, number>()
  xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1))
  return [...m].sort((a, b) => b[1] - a[1])[0] ?? null
}
export const median = (xs: number[]) => { const y = [...xs].sort((a, b) => a - b); const n = y.length; return n ? (n % 2 ? y[(n - 1) / 2] : (y[n / 2 - 1] + y[n / 2]) / 2) : 0 }

/** 나 사용설명서. 점수나 순위가 아니라 '나는 이럴 때 움직인다'는 관찰만 적는다. */
export function insights(s: State): Insight[] {
  const days = Object.values(s.days).filter((d) => d.pieces.length).sort((a, b) => (a.key < b.key ? -1 : 1))
  const all = days.flatMap((d) => d.pieces)
  const did = all.filter((p) => p.how !== 'already')
  const out: Insight[] = []
  if (days.length < 3 || all.length < 10) return out

  const band = (h: number) => part(h)
  const hrs = top(did.map((p) => band(new Date(p.at).getHours())))
  if (hrs && did.length >= 12 && hrs[1] / did.length > 0.3)
    out.push({ id: 'hour', title: `${hrs[0]}에 가장 잘 움직여요`, body: `어려운 일은 ${hrs[0]} 시간에 놓아 보세요. 그때 안 되면 다른 때는 더 어려운 게 당연해요.`, basis: `시작한 ${did.length}조각 중 ${hrs[1]}조각` })

  const folded = did.filter((p) => (p.level ?? 0) > 0)
  if (did.length >= 10 && folded.length / did.length > 0.35)
    out.push({ id: 'fold', title: '접으면 시작해요', body: '크게 두면 멈추고, 작게 접으면 손이 가요. 큰일을 앞에 두면 처음부터 한 번 접고 시작하세요.', basis: `시작한 ${did.length}조각 중 ${folded.length}조각이 접은 크기` })

  const timed = did.filter((p) => p.how === 'did' && (p.mins ?? 0) >= 2 && (p.est ?? 0) >= 2)
  if (timed.length >= 6) {
    const k = median(timed.map((p) => p.mins! / p.est!))
    if (k >= 1.25) out.push({ id: 'ratio', title: `예상보다 ${k.toFixed(1)}배 걸려요`, body: `10분이면 되겠다 싶은 일은 ${Math.round(10 * k)}분으로 잡으면 맞아요. 느린 게 아니라 어림이 짧은 거예요.`, basis: `시간을 잰 ${timed.length}조각의 가운데값` })
    else if (k <= 0.75) out.push({ id: 'ratio', title: '생각보다 빨리 끝나요', body: '하기 전에는 커 보여도 막상 하면 짧아요. 커 보인다는 느낌을 조금 덜 믿어도 돼요.', basis: `시간을 잰 ${timed.length}조각의 가운데값 ${k.toFixed(1)}배` })
  }

  const first = top(days.map((d) => name(s, [...d.pieces].sort((a, b) => a.at - b.at)[0])))
  if (first && first[1] >= 3) out.push({ id: 'first', title: `${josa(first[0], '이', '가')} 하루를 열어요`, body: '막막한 날에는 고민하지 말고 이것부터 하세요. 이미 여러 번 통한 방법이에요.', basis: `${days.length}일 중 ${first[1]}일의 첫 조각` })

  const pairs: string[] = []
  for (const d of days) {
    const ps = [...d.pieces].sort((a, b) => a.at - b.at)
    for (let i = 1; i < ps.length; i++) if (ps[i].at - ps[i - 1].at < 40 * 60000 && ps[i].thing !== ps[i - 1].thing) pairs.push(name(s, ps[i - 1]) + '→' + name(s, ps[i]))
  }
  const chain = top(pairs)
  if (chain && chain[1] >= 3) {
    const [a, b] = chain[0].split('→')
    out.push({ id: 'chain', title: `${a} 다음엔 ${b}`, body: `둘은 자주 붙어 다녀요. ${josa(b, '이', '가')} 안 되는 날은 ${a}부터 해 보세요.`, basis: `40분 안에 이어진 적 ${chain[1]}번` })
  }

  const low = days.filter((d) => d.thread === 1)
  if (low.length >= 3) {
    const n = low.reduce((m, d) => m + d.pieces.length, 0) / low.length
    out.push({ id: 'low', title: '실이 짧은 날에도 이어져요', body: `힘이 없다고 한 날에도 평균 ${n.toFixed(1)}조각을 꿰맸어요. 다음에 그런 날이 와도 0은 아니에요.`, basis: `실이 짧았던 ${low.length}일` })
  }
  return out
}

/** 진료 때 보여 줄 요약. 해석하지 않고 기록만 센다. */
export interface VisitRow { key: string; first: number | null; last: number | null; meals: number; med: boolean | null; out: boolean; pieces: number; rest: boolean }
export function visitRows(s: State, today: string, n: number): VisitRow[] {
  const meds = s.knots.filter((k) => k.kind === 'med')
  const out: VisitRow[] = []
  const end = keyToDate(today)
  for (let i = n - 1; i >= 0; i--) {
    const d0 = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)
    const key = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`
    const d = s.days[key]
    const ps = d?.pieces ?? []
    out.push({
      key, first: d?.opened ?? null, last: d ? (d.closed ?? d.last) : null,
      meals: ps.filter((p) => p.thing === 'meal').length,
      med: meds.length && d ? meds.some((k) => k.done[key]) : null,
      out: ps.some((p) => ['light', 'walk'].includes(p.thing) && (p.how === 'already' || (p.level ?? 9) <= 1)),
      pieces: ps.length, rest: !!d?.rest,
    })
  }
  return out
}
export const PHQ = [
  '일 또는 여가 활동을 하는 데 흥미나 즐거움을 느끼지 못함',
  '기분이 가라앉거나, 우울하거나, 희망이 없음',
  '잠이 들거나 계속 잠을 자는 것이 어려움, 또는 잠을 너무 많이 잠',
  '피곤하다고 느끼거나 기운이 거의 없음',
  '입맛이 없거나 과식을 함',
  '자신을 부정적으로 봄, 혹은 자신이 실패자라고 느끼거나 자신 또는 가족을 실망시킴',
  '신문을 읽거나 텔레비전 보는 것과 같은 일에 집중하는 것이 어려움',
  '다른 사람들이 주목할 정도로 너무 느리게 움직이거나 말을 함, 또는 반대로 평상시보다 많이 움직여서 너무 안절부절못하거나 들떠 있음',
  '자신이 죽는 것이 더 낫다고 생각하거나 어떤 식으로든 자신을 해칠 것이라고 생각함',
]
export const PHQ_OPT = ['전혀 아니다', '며칠 동안', '7일 이상', '거의 매일']
export const phqBand = (n: number) => (n < 5 ? '0–4' : n < 10 ? '5–9 가벼움' : n < 15 ? '10–14 중간' : n < 20 ? '15–19 중간보다 심함' : '20–27 심함')
