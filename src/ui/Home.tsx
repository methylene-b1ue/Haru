import { useEffect, useMemo, useRef, useState } from 'react'
import { AREAS, POSTURES, type Posture, type State, type Thing } from '../engine/types'
import { ENOUGH, leaving, suggest, upcoming, type Suggestion } from '../engine/suggest'
import { addPiece, asked, begin, peekToday, saveKnot, setPosture, setRest, setThread, skip, uid } from '../engine/store'
import { HOUR, MIN, clock, part, span } from '../engine/time'
import { minutes } from '../engine/fold'
import { WAKE } from '../engine/library'
import { past } from '../engine/korean'
import type { Sky } from '../engine/sun'
import { whyFor } from '../engine/evidence'
import { Cloth } from './Cloth'
import { Icon, dyeVars, say, type Nav } from './bits'
import { calmMotion } from './hooks'
import { sfx } from './sound'
import { canInstall, install, isIOS, isInstalled } from './install'

export interface Sewn { id: string; label: string; how: 'did' | 'bit' | 'already' }

const UP: Thing = { id: 'up', name: '몸 일으키기', area: 'up', from: 'bed', gap: 2, weight: 1, steps: WAKE.bed.filter((x) => x !== 'RISE').reverse().map((t, i) => ({ t, m: 0.5 - i * 0.05 })) }

export function Home({ s, now, sky, nav, sewn, clearSewn }: { s: State; now: number; sky: Sky; nav: Nav; sewn: Sewn | null; clearSewn: () => void }) {
  const day = peekToday(s, now) ?? { key: '', opened: now, last: now, thread: null, posture: null, pieces: [], skips: {} }
  const night = sky.mode === 'night'
  const h = new Date(now).getHours()
  const late = h >= 21 || h < s.set.dayStart
  const total = useMemo(() => Object.values(s.days).reduce((n, d) => n + d.pieces.length, 0), [s.days])
  const enough = day.pieces.length >= ENOUGH[day.thread ?? 2]
  const [done, setDone] = useState(false)
  const [ask, setAsk] = useState<string | null>(null)
  const first = total === 0

  useEffect(() => { setDone(false); if (sewn) { sfx.sewn(); say(`${past(sewn.label)}. 오늘 천에 꿰맸어요.`) } }, [sewn])

  // 한 번에 하나만, 조각을 꿰맨 다음에만 묻는다
  const nextAsk = (): string | null => {
    if (!day.thread && day.pieces.length) return 'thread'
    if (total >= 2 && !s.set.asked.med && !s.knots.some((k) => k.kind === 'med')) return 'med'
    if (total >= 5 && !s.set.asked.install && !isInstalled() && (canInstall() || isIOS())) return 'install'
    return null
  }
  const move = () => { clearSewn(); setAsk(nextAsk()) }

  useEffect(() => {
    if (!sewn || !done) return
    if (day.pieces.length === ENOUGH[day.thread ?? 2]) return // 충분하다는 말은 스스로 넘기게 둔다
    const t = setTimeout(move, 2600)
    return () => clearTimeout(t)
  }, [sewn, done])

  const occ = upcoming(s, now).find((o) => o.at - now < 8 * HOUR && o.at > now)
  const label = day.pieces.length ? `오늘의 조각보, ${day.pieces.length}조각` : '아직 물들지 않은 흰 모시 조각보'

  return (
    <main className={'home' + (sewn ? ' is-sewn' : '')}>
      <div className="backdrop"><Cloth day={day} light={sky} sewing={sewn?.id} onSewn={() => setDone(true)} label={label} /></div>
      <div className="window">
        <div className="bar">
          <button className="tag" onClick={() => nav.go({ v: 'today' })}>
            <b>{first ? '하루' : `${part(h)}`}</b><span>{first ? clock(now) : clock(now).replace(/^\S+ /, '')}</span>
          </button>
          <div className="bar-r">
            {!sewn && (late || enough) && day.pieces.length > 0 && !day.closed && <button className="tag" onClick={() => nav.go({ v: 'night' })}>하루 맺기</button>}
            <button className="tag sq" aria-label="더 보기" onClick={() => nav.go({ v: 'menu' })}><Icon n="menu" /></button>
          </div>
        </div>
        {!sewn && <button className="see" aria-label={`${label}. 오늘 보기`} onClick={() => nav.go({ v: 'today' })} />}
      </div>

      {sewn ? (
        <div className="sewn-note" onClick={() => (day.pieces.length !== ENOUGH[day.thread ?? 2]) && move()}>
          <div className="label">
            <h1>{sewn.how === 'bit' ? '한 만큼 꿰맸어요.' : `${past(sewn.label)}.`}</h1>
            {day.pieces.length === 1 && <p>오늘의 첫 조각이에요. 이 천은 언제나 꽉 차 있어요. 조각이 하나여도, 열이어도.</p>}
            {day.pieces.length === ENOUGH[day.thread ?? 2] && <>
              <p>오늘은 이만하면 충분해요. 더 해도 되고, 여기서 멈춰도 돼요.</p>
              <div className="row"><button className="btn sm" onClick={move}>조금 더 할래요</button><button className="btn sm line" onClick={() => { clearSewn(); nav.go({ v: late ? 'night' : 'today' }) }}>{late ? '하루 맺기' : '오늘 보기'}</button></div>
            </>}
          </div>
        </div>
      ) : (
        <div className="lower">
          {occ && day.posture && !leaving(s, now) && <Thread occ={occ} now={now} onOpen={() => nav.go({ v: 'knots' })} />}
          {!day.posture ? <WakeUp first={first} now={now} night={night} dayStart={s.set.dayStart} />
            : ask ? <Ask kind={ask} now={now} night={night} done={() => setAsk(null)} />
            : <Now s={s} now={now} night={night} nav={nav} posture={day.posture} rest={!!day.rest} />}
          <nav className="hems" aria-label="언제든 쓸 수 있는 것">
            <button onClick={() => nav.go({ v: 'catch' })}><Icon n="pocket" />꺼내기</button>
            <button onClick={() => nav.go({ v: 'already' })}><Icon n="needle" />이미 했어요</button>
            <button onClick={() => nav.go({ v: 'stuck' })}><Icon n="knot" />막혔어요</button>
          </nav>
        </div>
      )}
    </main>
  )
}

/** 다음 매듭까지 남은 실. 여섯 시간을 화면 한 폭으로 본다. */
function Thread({ occ, now, onOpen }: { occ: ReturnType<typeof upcoming>[number]; now: number; onOpen: () => void }) {
  const left = occ.at - now
  const w = Math.max(6, Math.min(100, (left / (6 * HOUR)) * 100))
  const soon = occ.knot.kind === 'appt' && occ.ready > now
  return (
    <button className="thread" onClick={onOpen}>
      <span className="thread-t"><b>{occ.knot.title}</b>까지 {span(left)}{soon ? ` · ${clock(occ.ready)}부터 준비` : ''}</span>
      <span className="thread-l" style={{ width: w + '%' }} aria-hidden="true"><i /></span>
    </button>
  )
}

const POSE: Record<Posture, { t: string; d: React.ReactNode }> = {
  bed: { t: '누워 있어요', d: <><circle cx="11" cy="29" r="4.4" /><path d="M17 31.5h27M17 31.5c6-7 14-8 27-3" /><path d="M4 38h42" /></> },
  sit: { t: '앉아 있어요', d: <><circle cx="21" cy="9.5" r="4.6" /><path d="M21 15.5v13h12v11" /><path d="M21 20l9 4M13 28.500v11M13 28.500h8" /></> },
  stand: { t: '서 있어요', d: <><circle cx="25" cy="7" r="4.6" /><path d="M25 13v15M25 28l-5 13M25 28l5 13M25 17l-7 8M25 17l7 8" /></> },
  out: { t: '밖이에요', d: <><circle cx="19" cy="9" r="4.4" /><path d="M19 15l-1 13M18 28l-6 12M18 28l7 5 1 8M19 18l8 5M19 18l-7 6" /><path d="M39 6v34M33 13c0-9 12-9 12 0s-2 10-6 10-6-3-6-10z" /></> },
}

/** 하루의 문. 언제 열어도 여기서부터가 오늘이다. */
function WakeUp({ first, now, night, dayStart }: { first: boolean; now: number; night: boolean; dayStart: number }) {
  const h = new Date(now).getHours()
  const hello = first ? '지금 몸이 어디에 있어요?' : h >= dayStart && h < 11 ? '아침이에요. 몸은 어디 있어요?' : h >= 11 && h < 21 ? '여기서부터가 오늘이에요. 몸은 어디 있어요?' : '왔네요. 몸은 어디 있어요?'
  return (
    <section className="card wake" style={dyeVars('chija', night)}>
      {first && <p className="small">조각난 하루를 이어 붙여, 온전한 한 장으로 만드는 곳이에요.</p>}
      <h1>{hello}</h1>
      <div className="poses">
        {POSTURES.map((p) => (
          <button key={p} onClick={() => { sfx.tap(); setPosture(Date.now(), p) }}>
            <svg viewBox="0 0 50 46" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{POSE[p].d}</svg>
            {POSE[p].t}
          </button>
        ))}
      </div>
      {first && <p className="small">적는 것은 모두 이 기기에만 남아요. 가입도 없어요.</p>}
    </section>
  )
}

/** 지금 한 조각. 목록은 보여 주지 않는다. */
function Now({ s, now, night, nav, posture, rest }: { s: State; now: number; night: boolean; nav: Nav; posture: Posture; rest: boolean }) {
  const day = peekToday(s, now)!
  const key = `${day.pieces.length}|${JSON.stringify(day.skips)}|${posture}|${day.thread}|${rest}|${s.items.length}|${s.knots.length}|${Math.floor(now / (10 * MIN))}`
  const list = useMemo(() => {
    const xs = suggest(s, now)
    const up = Object.values(s.days).flatMap((d) => d.pieces).filter((p) => p.thing === 'up').reduce((m, p) => Math.max(m, p.at), 0)
    if (posture === 'bed' && now - up > 2 * HOUR && !(day.skips.up > 0)) {
      const u: Suggestion = { thing: UP, level: UP.steps.length - 1, why: '일어나자는 게 아니에요. 누운 채로 하나만요.', tag: 'need' }
      return xs[0]?.tag === 'first' || xs[0]?.tag === 'med' ? [xs[0], u, ...xs.slice(1)] : [u, ...xs]
    }
    return xs
  }, [key])
  const out = leaving(s, now)
  const g = list[0]
  const [lv, setLv] = useState<{ id: string; level: number } | null>(null)
  const [flap, setFlap] = useState(false)
  const box = useRef<HTMLElement>(null)
  const drag = useRef<number | null>(null)
  if (out) return <LeaveCard title={out.knot.title} at={out.at} leave={out.leave} now={now} night={night} onGo={() => nav.go({ v: 'leave', id: out.knot.id })} />
  const level = lv && lv.id === g.thing.id ? lv.level : g.level
  const step = g.thing.steps[level]
  const max = g.thing.steps.length - 1
  const isUp = g.thing.id === 'up'
  const skipped = Object.values(day.skips).reduce((a, b) => a + b, 0)

  const fold = () => {
    if (level >= max || flap) return
    sfx.fold()
    if (calmMotion()) { setLv({ id: g.thing.id, level: level + 1 }); return }
    setFlap(true)
    setTimeout(() => { setLv({ id: g.thing.id, level: level + 1 }); setFlap(false) }, 430)
    say(`접었어요. ${g.thing.steps[level + 1].t}`)
  }
  const start = () => {
    sfx.tap()
    if (isUp) nav.go({ v: 'wakeflow' })
    else begin(Date.now(), g.thing, level)
  }
  const other = () => { sfx.tap(); setLv(null); skip(Date.now(), g.thing.id) }

  return (
    <section ref={box} className={'card now' + (flap ? ' folding' : '')} data-fold={Math.min(3, level)} style={dyeVars(AREAS[g.thing.area].dye, night)}
      onPointerDown={(e) => { drag.current = e.clientY }}
      onPointerUp={(e) => { if (drag.current !== null && e.clientY - drag.current > 56 && !isUp) fold(); drag.current = null }}>
      <div className="flap" aria-hidden="true" />
      <div className="card-in">
        <p className="meta"><span>{AREAS[g.thing.area].name}</span><span>{minutes(step.m)}</span>
          <button className="why" onClick={() => nav.go({ v: 'why', id: isUp ? 'ba' : whyFor(g.thing.area, level) })}>왜 이걸?</button></p>
        <h1 key={step.t}>{step.t}</h1>
        <p className="reason">{g.why}</p>
        {level > 0 && !isUp && <p className="creases"><span aria-hidden="true">{Array.from({ length: level }, (_, i) => <i key={i} />)}</span>
          {level === max ? '더 접을 수 없을 만큼 작아요' : `원래는 ‘${g.thing.steps[0].t}’`}
          <button className="text" onClick={() => { sfx.tap(); setLv({ id: g.thing.id, level: level - 1 }) }}>펼치기</button></p>}
        {skipped >= 3 && !isUp && <p className="reason">고르는 것도 힘이 드는 일이에요. <button className="text" onClick={() => nav.go({ v: 'pull' })}>대신 뽑아 줄까요?</button></p>}
      </div>
      <div className="acts">
        <button className="btn" onClick={start}>{isUp ? '발가락부터 할게요' : '할게요'}</button>
        <div className="pair">
          {!isUp && <button className="btn line" onClick={fold} disabled={level >= max}><Icon n="fold" s={20} />더 작게</button>}
          <button className="btn line" onClick={other}><Icon n="other" s={20} />다른 거</button>
          {posture !== 'stand' && isUp && <button className="btn line" onClick={() => setPosture(Date.now(), 'sit')}>앉았어요</button>}
        </div>
        {(posture === 'bed' || day.thread === 1) && !rest && day.pieces.length > 0 && <button className="text center" onClick={() => setRest(Date.now(), true)}>오늘은 쉬는 날로 할래요</button>}
        {rest && <button className="text center" onClick={() => setRest(Date.now(), false)}>쉬는 날이에요. 다시 바꾸기</button>}
      </div>
    </section>
  )
}

function LeaveCard({ title, at, leave, now, night, onGo }: { title: string; at: number; leave: number; now: number; night: boolean; onGo: () => void }) {
  return (
    <section className="card now" data-fold="0" style={dyeVars('honghwa', night)}>
      <div className="card-in">
        <p className="meta"><span>{clock(at)}</span></p>
        <h1>{title}, 이제 나갈 준비할 때예요</h1>
        <p className="reason">{leave > now ? `${clock(leave)}에 문을 나서면 돼요. ${span(leave - now)} 남았어요.` : '지금 나서면 돼요. 늦을 것 같으면 먼저 한마디 보내요.'}</p>
      </div>
      <div className="acts"><button className="btn" onClick={onGo}>한 가지씩 챙길게요</button></div>
    </section>
  )
}

/** 조각을 꿰맨 다음에 하나씩만 묻는다. 모두 건너뛸 수 있다. */
function Ask({ kind, now, night, done }: { kind: string; now: number; night: boolean; done: () => void }) {
  const [v, setV] = useState(1.6)
  const [time, setTime] = useState('09:00')
  const [name, setName] = useState('')
  const never = (k: string) => { asked(k, now); done() }
  if (kind === 'thread') {
    const t = Math.round(v) as 1 | 2 | 3
    const words = { 1: ['짧아요', '세 조각이면 넉넉한 날이에요.'], 2: ['보통이에요', '다섯 조각쯤이면 충분해요.'], 3: ['넉넉해요', '여덟 조각까지 해도 좋아요.'] }[t]
    return (
      <section className="card" style={dyeVars('ok', night)}>
        <div className="card-in">
          <h1>오늘 쓸 수 있는 힘은 얼마나 있어요?</h1>
          <p className="reason">실을 당겨 보세요. 하루의 크기를 여기에 맞출게요.</p>
          <div className="spool">
            <svg viewBox="0 0 34 44" aria-hidden="true"><path d="M5 4h24M5 40h24" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /><path d="M9 6h16v32H9z" fill="currentColor" opacity=".25" /><path d="M9 11h16M9 16h16M9 21h16M9 26h16M9 31h16" stroke="currentColor" strokeWidth="2" /></svg>
            <input type="range" id="thread-range" min="1" max="3" step="0.02" value={v} aria-label="오늘 힘의 길이" aria-valuetext={words[0]} style={{ '--p': ((v - 1) / 2) * 100 + '%' } as React.CSSProperties} onChange={(e) => setV(+e.target.value)} />
          </div>
          <p className="big-line">{words[0]}. <span>{words[1]}</span></p>
        </div>
        <div className="acts"><button className="btn" onClick={() => { sfx.fold(); setThread(Date.now(), t); done() }}>이만큼이에요</button><button className="text center" onClick={() => { setThread(Date.now(), 2); done() }}>모르겠어요</button></div>
      </section>
    )
  }
  if (kind === 'med') return (
    <section className="card" style={dyeVars('somok', night)}>
      <div className="card-in">
        <h1>매일 챙겨 먹는 약이 있어요?</h1>
        <p className="reason">때가 되면 맨 앞에 보여 주고, 먹은 시각을 남겨 둘게요.</p>
        <div className="fields">
          <label htmlFor="med-name">부르는 이름</label><input id="med-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="아침 약" maxLength={20} />
          <label htmlFor="med-time">먹는 때</label><input id="med-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>
      <div className="acts"><button className="btn" onClick={() => { if (time) saveKnot({ id: uid(), title: name.trim() || '아침 약', at: time, daily: true, kind: 'med', travel: 0, prep: 0, done: {} }); never('med') }}>이때 알려 주세요</button><button className="text center" onClick={() => never('med')}>없어요</button></div>
    </section>
  )
  return (
    <section className="card" style={dyeVars('podo', night)}>
      <div className="card-in">
        <h1>내일의 내가 찾기 쉽게 둘까요?</h1>
        <p className="reason">{isIOS() ? '아래쪽 공유 버튼을 누르고 ‘홈 화면에 추가’를 고르면 앱처럼 열려요.' : '홈 화면에 두면 앱처럼 열리고, 인터넷이 없어도 돼요.'}</p>
      </div>
      <div className="acts">{canInstall() && <button className="btn" onClick={async () => { await install(); never('install') }}>홈 화면에 두기</button>}<button className={canInstall() ? 'text center' : 'btn'} onClick={() => never('install')}>{canInstall() ? '나중에요' : '알겠어요'}</button></div>
    </section>
  )
}
export { addPiece }
