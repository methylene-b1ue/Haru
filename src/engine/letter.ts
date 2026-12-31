import type { Day, Item, Piece } from './types'
import { clock, part } from './time'
import { rng, pick } from './rng'
import { past } from './korean'

/**
 * 하루 이야기. 우울한 기억은 "아무것도 못 했다"로 뭉뚱그려지기 쉽다.
 * 그래서 칭찬 대신 시각이 붙은 구체적인 장면으로 되돌려 준다. 판단하는 낱말은 쓰지 않는다.
 */
export function story(d: Day, items: Item[] = []): string[] {
  const r = rng('이야기' + d.key)
  const h = new Date(d.opened).getHours()
  const ps = [...d.pieces].sort((a, b) => a.at - b.at)
  const out: string[] = []

  if (!ps.length) {
    if (d.rest) return ['쉬기로 정한 날이에요.', '정하고 쉬었으니, 흰 모시 한 장으로 충분해요.']
    return [`${clock(d.opened)}에 여기 들렀어요.`, '남긴 조각은 없지만 천은 그대로 온전한 한 장이에요. 흰 모시도 조각보의 한 가지예요.']
  }

  if (h >= 12 && h < 18) out.push(`${clock(d.opened)}에 시작한 하루였어요. 거기서부터가 오늘이었어요.`)
  else if (h >= 18 || h < 5) out.push(`${part(h)}에 문을 연 하루였어요. 늦었어도 문은 열렸어요.`)
  else out.push(`${clock(d.opened)}에 하루를 열었어요.`)

  const heavy = (p: Piece) => (p.thing.startsWith('i:') ? 3 : 0) + (p.area === 'admin' || p.area === 'work' ? 2 : 0) + (p.area === 'people' ? 1.5 : 0) + (p.level === 0 ? 1 : 0) + (p.area === 'joy' ? 1 : 0)
  const told = new Set<string>([ps[0].id])
  for (const p of [...ps].sort((a, b) => heavy(b) - heavy(a))) {
    if (told.size >= 4) break
    if (![...told].some((id) => ps.find((q) => q.id === id)!.thing === p.thing)) told.add(p.id)
  }
  const scenes = ps.filter((p) => told.has(p.id)).map((p) => scene(p, items))
  out.push(scenes.join(' '))
  const more = ps.length - told.size
  if (more > 0) out.push(`그 사이사이에 ${more === 1 ? '한 조각' : `${more}조각`}이 더 있어요.`)

  const folded = ps.filter((p) => p.how === 'did' && (p.level ?? 0) > 0).length
  const bit = ps.filter((p) => p.how === 'bit').length
  if (folded >= 2) out.push(`${folded}번은 일을 접어서 했어요. 그만둔 게 아니라 크기를 바꾼 거예요.`)
  else if (bit) out.push('하다가 멈춘 일도 한 만큼은 남아 있어요.')
  if (d.rest) out.push('쉬는 날로 정하고도 이만큼 자기를 챙겼어요.')

  out.push(pick(r, [
    '크기가 제각각인 조각들이 오늘을 이어 붙였어요.',
    '내일은 이 천 옆에 새 천이 놓여요. 오늘 것은 그대로예요.',
    '이 모양의 천은 오늘 하루에만 있어요.',
    '여기까지가 오늘이에요. 남은 건 내일의 천에 놓으면 돼요.',
  ]))
  return out
}

function scene(p: Piece, items: Item[]): string {
  if (p.how === 'already') return `${p.label}.`
  const when = clock(p.at)
  const it = p.thing.startsWith('i:') ? items.find((i) => 'i:' + i.id === p.thing) : undefined
  if (it) {
    const days = Math.floor((p.at - it.created) / 86400000)
    if (days >= 3) return `적어 둔 지 ${days}일 된 ‘${it.text}’에 ${when}, 손을 댔어요.`
  }
  if (p.how === 'bit') return `${when}에는 ‘${p.label}’에 손을 댔어요.`
  return `${when}에 ${past(p.label)}.`
}
