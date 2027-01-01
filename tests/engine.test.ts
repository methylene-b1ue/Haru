import { describe, expect, it } from 'vitest'
import { parse, splitDump } from '../src/engine/parse'
import { josa, past } from '../src/engine/korean'
import { area, layCloth } from '../src/engine/cloth'
import { isRisk, withoutRisk } from '../src/engine/risk'
import { sky, sunPos, sunset } from '../src/engine/sun'
import { foldText } from '../src/engine/fold'
import { LIBRARY } from '../src/engine/library'
import { suggest, leaving, occurrence } from '../src/engine/suggest'
import { toICS } from '../src/engine/ics'
import { story } from '../src/engine/letter'
import { insights } from '../src/engine/insights'
import { blank, heal } from '../src/engine/store'
import { clock, dayKey, span } from '../src/engine/time'
import type { Day, Knot, Piece, State } from '../src/engine/types'
import { DYES, contrast } from '../src/engine/dyes'

const NOW = new Date(2027, 0, 6, 14, 20) // 수요일 오후 2:20
const P = (x: string) => parse(x, NOW)

describe('한국어로 적은 때 알아듣기', () => {
  it.each([
    ['내일 3시 치과', { text: '치과', at: '2027-01-07T15:00' }],
    ['내일 오전 10시 반에 은행 가기', { text: '은행 가기', at: '2027-01-07T10:30' }],
    ['금요일까지 세금 내기', { text: '세금 내기', due: '2027-01-08' }],
    ['다음 주 화요일 7시 저녁 약속', { text: '저녁 약속', at: '2027-01-12T19:00' }],
    ['다음주 월요일 회의 자료', { text: '회의 자료', due: '2027-01-11' }],
    ['1월 20일 오후 2시 30분 정신과', { text: '정신과', at: '2027-01-20T14:30' }],
    ['매일 아침 9시 약 먹기', { text: '약 먹기', daily: '09:00' }],
    ['매일 밤 11시 멜라토닌', { text: '멜라토닌', daily: '23:00' }],
    ['5시 엄마 전화', { text: '엄마 전화', at: '2027-01-06T17:00' }],
    ['9시 약속', { text: '약속', at: '2027-01-06T21:00' }],
    ['모레 이사 업체 전화', { text: '이사 업체 전화', due: '2027-01-08' }],
    ['3일 뒤 택배 반품', { text: '택배 반품', due: '2027-01-09' }],
    ['12/31 여권 갱신', { text: '여권 갱신', due: '2027-12-31' }],
    ['19:30 온라인 모임', { text: '온라인 모임', at: '2027-01-06T19:30' }],
    ['설거지', { text: '설거지' }],
    ['3시간 자기', { text: '3시간 자기' }],
    ['두 시에 병원 전화', { text: '병원 전화', at: '2027-01-07T14:00' }],
  ])('%s', (x, want) => expect(P(x)).toEqual(want))
  it('쏟아 낸 글을 나눈다', () => {
    expect(splitDump('빨래, 답장하기\n- 내일 3시 치과\n1. 세금')).toEqual(['빨래', '답장하기', '내일 3시 치과', '세금'])
    expect(splitDump('  \n')).toEqual([])
  })
})

describe('우리말 활용', () => {
  it.each([
    ['물 세 모금 마시기', '물 세 모금 마셨어요'], ['커튼 걷기', '커튼 걷었어요'], ['밖에 나가 10분 걷기', '밖에 나가 10분 걸었어요'],
    ['쓰레기 하나 줍기', '쓰레기 하나 주웠어요'], ['빨랫감 한곳에 모으기', '빨랫감 한곳에 모았어요'], ['창문 한 뼘 열기', '창문 한 뼘 열었어요'],
    ['그릇에 물 받아 두기', '그릇에 물 받아 뒀어요'], ['바깥 보기', '바깥 봤어요'], ['두 줄 보내기', '두 줄 보냈어요'], ['마시고 싶은 것 고르기', '마시고 싶은 것 골랐어요'],
    ['5분 눕기', '5분 누웠어요'], ['욕실 불 켜기', '욕실 불 켰어요'], ['현관에 서기', '현관에 섰어요'], ['세 가지만 적기', '세 가지만 적었어요'],
    ['이불 반듯하게 펴기', '이불 반듯하게 폈어요'], ['3분 양치하기', '3분 양치했어요'], ['노래 세 곡 듣기', '노래 세 곡 들었어요'], ['컵 손에 쥐기', '컵 손에 쥐었어요'],
    ['첫 줄만 쓰기', '첫 줄만 썼어요'], ['치과 예약', '치과 예약을 했어요'], ['빨래 다 개서 넣기', '빨래 다 개서 넣었어요'], ['수건만 개기', '수건만 갰어요'],
    ['그 자리로 가 보기', '그 자리로 가 봤어요'], ['장 봐 오기', '장 봐 왔어요'], ['로션 바르기', '로션 발랐어요'], ['하나 떠올리기', '하나 떠올렸어요'], ['양말 신기', '양말 신었어요'],
  ])('%s', (a, b) => expect(past(a)).toBe(b))
  it('조사', () => { expect(josa('물', '이', '가')).toBe('물이'); expect(josa('세수', '이', '가')).toBe('세수가') })
  it('살림 목록의 모든 단계가 -기로 끝나 활용된다', () => {
    for (const t of LIBRARY) for (const x of t.steps) expect(past(x.t), x.t).toMatch(/[가-힣]어요$/)
    for (const t of LIBRARY) for (const x of t.steps) expect(past(x.t), x.t).not.toMatch(/(을|를) 했어요$/)
  })
})

describe('조각보', () => {
  const ps = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, dye: 'jjok' as const }))
  it.each([0, 1, 5, 12, 40])('조각이 %i개여도 천은 빈틈없이 꽉 찬다', (n) => {
    const c = layCloth('2027-01-06', ps(n), 1.3, 1)
    expect(c.reduce((s, x) => s + area(x.poly), 0)).toBeCloseTo(1.3, 6)
    expect(new Set(c.filter((x) => x.id).map((x) => x.id)).size).toBe(n)
  })
  it('같은 날은 언제나 같은 천이고, 조각을 더해도 나머지는 거의 움직이지 않는다', () => {
    const a = layCloth('k', ps(6), 1, 1), b = layCloth('k', ps(6), 1, 1), c = layCloth('k', ps(7), 1, 1)
    expect(a).toEqual(b)
    const key = (x: { poly: unknown }) => JSON.stringify(x.poly)
    const same = a.filter((x) => c.some((y) => key(x) === key(y))).length
    expect(same).toBeGreaterThanOrEqual(a.length - 1)
  })
  it('큰 글자가 올라가는 진한 색은 대비가 충분하다', () => {
    for (const d of ['jjok', 'ssuk', 'gam', 'somok', 'podo', 'ok', 'honghwa'] as const) expect(contrast(DYES[d].shades[0], '#fffdf6'), d).toBeGreaterThan(4.5)
    expect(contrast(DYES.chija.shades[0], '#1d1b18')).toBeGreaterThan(4.5)
  })
})

describe('위험 신호', () => {
  it('같이 적은 다른 할 일은 남긴다', () => expect(withoutRisk('내일 3시 치과\n죽고 싶다\n우유 사기')).toBe('내일 3시 치과\n우유 사기'))
  it.each(['죽고 싶다', '그냥 사라지고 싶어', '살기 싫다', '없어졌으면 좋겠다', '자해 충동'])('알아본다: %s', (x) => expect(isRisk(x)).toBe(true))
  it.each(['배고파 죽겠다', '피곤해 죽을 것 같아', '빨리 끝내고 싶다', '목요일 회의', '살 것 적기', '생일 선물'])('넘긴다: %s', (x) => expect(isRisk(x)).toBe(false))
})

describe('해와 빛', () => {
  const seoul = [37.57, 126.98] as const
  it('서울의 해 지는 시각이 실제와 5분 안으로 맞는다', () => {
    // 2027-01-06 서울 일몰 17:29 KST
    const t = sunset(Date.UTC(2027, 0, 6, 3), ...seoul)!
    expect(Math.abs(t - Date.UTC(2027, 0, 6, 8, 29))).toBeLessThan(5 * 60000)
  })
  it('한낮은 낮, 한밤은 밤', () => {
    expect(sky(Date.UTC(2027, 5, 21, 3, 30), ...seoul).mode).toBe('day')
    expect(sky(Date.UTC(2027, 5, 21, 15), ...seoul).mode).toBe('night')
    expect(sunPos(Date.UTC(2027, 5, 21, 3, 32), ...seoul).alt).toBeCloseTo(75.9, 0)
  })
})

const day = (s: State, now: Date, f: Partial<Day> = {}): Day => {
  const key = dayKey(+now)
  return (s.days[key] = { key, opened: +now, last: +now, thread: null, posture: 'sit', pieces: [], skips: {}, ...f })
}
const piece = (thing: string, at: Date, x: Partial<Piece> = {}): Piece => ({ id: thing + +at, at: +at, thing, area: LIBRARY.find((t) => t.id === thing)?.area ?? 'admin', label: '물 한 모금 마시기', how: 'did', level: 2, of: 4, ...x })

describe('추천', () => {
  it('누워 있을 때는 누운 채로 할 수 있는 가장 작은 일을 준다', () => {
    const s = blank(+NOW); day(s, NOW, { posture: 'bed' })
    const g = suggest(s, +NOW)[0]
    expect(g.thing.from).toBe('bed')
    expect(g.level).toBe(g.thing.steps.length - 1)
  })
  it('먹은 기록이 없는 오후에는 밥이 위로 온다', () => {
    const s = blank(+NOW); day(s, NOW, { posture: 'stand', thread: 2, pieces: [piece('water', NOW)] })
    expect(suggest(s, +NOW)[0].thing.id).toBe('meal')
  })
  it('방금 한 일은 다시 권하지 않는다', () => {
    const s = blank(+NOW); day(s, NOW, { pieces: [piece('water', NOW)] })
    expect(suggest(s, +NOW).some((x) => x.thing.id === 'water')).toBe(false)
  })
  it('넘기면 순서가 뒤로 밀린다', () => {
    const s = blank(+NOW); day(s, NOW)
    const a = suggest(s, +NOW)[0].thing.id
    s.days[dayKey(+NOW)].skips[a] = 1
    expect(suggest(s, +NOW)[0].thing.id).not.toBe(a)
  })
  it('오늘까지인 일은 앞으로, 지난 일은 탓하지 않는다', () => {
    const s = blank(+NOW); day(s, NOW, { posture: 'stand', thread: 3, pieces: [piece('meal', NOW), piece('light', NOW)] })
    s.items.push({ id: 'a', text: '세금 내기', ...foldText('세금 내기'), created: +NOW, touched: +NOW, due: '2027-01-04' })
    const g = suggest(s, +NOW).find((x) => x.thing.item === 'a')!
    expect(g.why).not.toMatch(/늦|밀린|못/)
    expect(suggest(s, +NOW)[0].thing.item).toBe('a')
  })
  const med: Knot = { id: 'm', title: '아침 약', at: '09:00', daily: true, kind: 'med', travel: 0, prep: 0, done: {} }
  it('약은 시각이 되면 가장 먼저, 네 시간이 지나면 권하지 않는다', () => {
    const s = blank(+NOW); s.knots.push(med)
    const t9 = new Date(2027, 0, 6, 9, 5), t14 = new Date(2027, 0, 6, 14, 0)
    day(s, t9)
    expect(suggest(s, +t9)[0].tag).toBe('med')
    expect(suggest(s, +t14).some((x) => x.tag === 'med')).toBe(false)
    s.knots[0] = { ...med, done: { '2027-01-06': +t9 } }
    expect(suggest(s, +t9).some((x) => x.tag === 'med')).toBe(false)
    expect(occurrence(s.knots[0], +t9, 5)!.at).toBe(+new Date(2027, 0, 7, 9, 0))
  })
  it('약속은 이동과 준비 시간의 1.5배를 거꾸로 세어 알린다', () => {
    const s = blank(+NOW)
    s.knots.push({ id: 'k', title: '치과', at: '2027-01-06T16:00', daily: false, kind: 'appt', travel: 30, prep: 30, done: {} })
    expect(leaving(s, +new Date(2027, 0, 6, 14, 30))).toBeNull()
    expect(leaving(s, +new Date(2027, 0, 6, 14, 41))?.knot.id).toBe('k')
  })
  it('새벽 두 시는 아직 어제이고, 밤에는 낮의 집안일을 권하지 않는다', () => {
    const t = new Date(2027, 0, 7, 2, 0)
    expect(dayKey(+t)).toBe('2027-01-06')
    const s = blank(+t); day(s, t)
    expect(suggest(s, +t).slice(0, 3).some((x) => ['laundry', 'floor', 'light', 'walk'].includes(x.thing.id))).toBe(false)
  })
  it('아무 조건에서나 권할 것이 있다', () => {
    for (let h = 0; h < 24; h++) for (const posture of ['bed', 'sit', 'stand', 'out'] as const) for (const rest of [true, false]) {
      const t = new Date(2027, 0, 6, h, 10); const s = blank(+t); day(s, t, { posture, rest })
      expect(suggest(s, +t).length, `${h} ${posture}`).toBeGreaterThan(3)
    }
  })
})

describe('접기', () => {
  it.each([['엄마한테 전화', 'people'], ['정신과 예약하기', 'admin'], ['보고서 쓰기', 'work'], ['방 청소', 'home'], ['넷플릭스 해지', 'admin'], ['알 수 없는 무언가', 'admin']])('%s', (x, a) => {
    const f = foldText(x)
    expect(f.area).toBe(a)
    expect(f.steps[0].t).toBe(x)
    for (let i = 1; i < f.steps.length; i++) expect(f.steps[i].m).toBeLessThan(f.steps[i - 1].m)
    expect(f.steps.at(-1)!.m).toBeLessThanOrEqual(0.7)
  })
  it('살림 목록은 접을수록 작아지고, 끝은 1분을 넘지 않는다', () => {
    for (const t of LIBRARY) { t.steps.forEach((x, i) => i && expect(x.m, t.id).toBeLessThan(t.steps[i - 1].m)); expect(t.steps.at(-1)!.m, t.id).toBeLessThanOrEqual(1) }
  })
})

describe('이야기와 관찰', () => {
  it('구체적인 시각으로 말하고, 판단하는 말을 쓰지 않는다', () => {
    const s = blank(+NOW)
    const d = day(s, NOW, { pieces: [piece('water', NOW, { label: '물 세 모금 마시기' }), piece('teeth', new Date(2027, 0, 6, 15), { label: '30초만 칫솔질하기' })] })
    const t = story(d).join(' ')
    expect(t).toContain('오후 2시 20분에 물 세 모금 마셨어요.')
    expect(t).not.toMatch(/못했|실패|게으|아쉽|최고|대단|완벽/)
    expect(story({ ...d, pieces: [] }).join(' ')).toContain('온전한 한 장')
  })
  it('기록이 적으면 아무 말도 하지 않는다', () => expect(insights(blank())).toEqual([]))
  it('걸린 시간의 배율을 찾는다', () => {
    const s = blank(+NOW)
    for (let i = 0; i < 6; i++) { const t = new Date(2027, 0, 1 + i, 15); day(s, t, { pieces: [piece('dishes', t, { mins: 16, est: 10, level: 1 }), piece('water', new Date(+t + 60000), { mins: 1, est: 1 })] }) }
    expect(insights(s).find((x) => x.id === 'ratio')?.title).toContain('1.6배')
    expect(insights(s).find((x) => x.id === 'chain')?.title).toBe('설거지 다음엔 물 마시기')
  })
})

describe('그 밖', () => {
  it('달력 파일은 규격대로 접히고 알람을 담는다', () => {
    const x = toICS([{ id: '1', title: '아주아주 긴 이름의 약을 매일 아침 잊지 않고 챙겨 먹기, 물 한 컵과 함께', at: '09:00', daily: true, kind: 'med', travel: 0, prep: 0, done: {} }, { id: '2', title: '치과', at: '2027-01-07T15:00', daily: false, kind: 'appt', travel: 30, prep: 20, done: {} }], NOW)
    expect(x).toContain('RRULE:FREQ=DAILY'); expect(x).toContain('TRIGGER:-PT60M'); expect(x).toContain('DTSTART:20270107T150000')
    for (const l of x.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
  it('망가진 저장값도 고쳐서 연다', () => {
    expect(heal(null)).toBeNull(); expect(heal({ foo: 1 })).toBeNull()
    const s = heal({ days: { a: { key: 'a', opened: 1, last: 1 } }, items: 'x' })!
    expect(s.items).toEqual([]); expect(s.days.a.pieces).toEqual([]); expect(s.set.dayStart).toBe(5)
  })
  it('시간을 뭉뚱그려 말한다', () => { expect(clock(new Date(2027, 0, 1, 12, 0))).toBe('낮 12시'); expect(clock(new Date(2027, 0, 1, 0, 5))).toBe('새벽 12시 5분'); expect(span(95 * 60000)).toBe('1시간 반'); expect(span(61 * 60000)).toBe('1시간') })
})

describe('물감과 글자', () => {
  it('어느 물감이든, 낮이든 밤이든 단추 글자가 또렷하다', async () => {
    const { dyeVars } = await import('../src/ui/bits')
    const { DYES, contrast } = await import('../src/engine/dyes')
    for (const d of Object.keys(DYES) as (keyof typeof DYES)[]) for (const n of [false, true]) {
      const v = dyeVars(d, n) as Record<string, string>
      expect(contrast(v['--dye'], v['--on']), `${d} ${n} 바탕`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(v['--dye-soft'], v['--on']), `${d} ${n} 보조`).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('두 기기의 기록', async () => {
  const { merge, settle } = await import('../src/engine/merge')
  const { split, join } = await import('../src/ui/host')
  const { blank } = await import('../src/engine/store')
  const piece = (id: string, at: number) => ({ id, at, thing: 'water', area: 'eat' as const, label: '물', how: 'did' as const })
  const day = (key: string, last: number, ps: ReturnType<typeof piece>[], x = {}) => ({ key, opened: last, last, thread: null, posture: null, pieces: ps, skips: {}, ...x })
  const A = { ...blank(1000), saved: 200, days: { '2027-01-05': day('2027-01-05', 5, [piece('a', 1), piece('b', 3)], { note: '맑음' }) } }
  const B = { ...blank(900), saved: 300, days: { '2027-01-05': day('2027-01-05', 9, [piece('b', 3), piece('c', 2)]), '2027-01-06': day('2027-01-06', 9, []) } }
  it('양쪽의 조각을 모두 남기고 겹친 것은 하나로 둔다', () => {
    const m = merge(A, B)
    expect(m.days['2027-01-05'].pieces.map((p) => p.id)).toEqual(['a', 'c', 'b'])
    expect(m.days['2027-01-05'].note).toBe('맑음')
    expect(Object.keys(m.days)).toHaveLength(2)
    expect(m.saved).toBe(300)
    expect(m.created).toBe(900)
  })
  it('한쪽만 바뀌었으면 그쪽을 그대로 쓴다. 지운 것이 되살아나지 않는다', () => {
    expect(settle(A, B, 200)).toBe(B)
    expect(settle(B, A, 200)).toBe(B)
    expect(settle(null, A, 0)).toBe(A)
    expect(settle(A, null, 0)).toBe(A)
    expect(settle(A, B, 100)).not.toBe(A)
  })
  it('달마다 나눠 담았다가 그대로 되돌린다', () => {
    const s = { ...B, items: [{ id: 'i1', text: '우유', area: 'eat' as const, steps: [], created: Date.UTC(2026, 11, 3), touched: 1 }, { id: 'i2', text: '세금', area: 'body' as const, steps: [], created: Date.UTC(2027, 0, 3), touched: 1 }], days: { ...B.days, '2026-12-31': day('2026-12-31', 1, [piece('z', 1)]) } }
    const docs = split(s)
    expect([...docs.keys()]).toEqual(['i-2026-12', 'i-2027-01', 'm-2027-01', 'm-2026-12', 'core'])
    const back = join([...docs].map(([id, d]) => ({ id, data: JSON.parse(JSON.stringify(d)) as Record<string, unknown> })))!
    expect(JSON.parse(JSON.stringify(back))).toEqual(JSON.parse(JSON.stringify(s)))
    expect(join([{ id: 'm-2027-01', data: { days: {} } }])).toBeNull()
  })
})
