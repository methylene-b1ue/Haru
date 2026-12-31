import { useEffect, useRef, useState } from 'react'
import { AREAS, type State } from '../engine/types'
import { addPiece, begin, doneKnot, dropActive, extend, finish, refold, setMode, setPosture } from '../engine/store'
import { HOUR, MIN, clock, span } from '../engine/time'
import { WAKE } from '../engine/library'
import { nextStand, occurrence } from '../engine/suggest'
import { Icon, Scene, dyeVars, say, type Nav } from './bits'
import { calmMotion, useAwake } from './hooks'
import { allowMotion, faceDown, uprightness, watchTilt } from './sensors'
import { setNoise, sfx } from './sound'
import type { Sewn } from './Home'

/** 하는 중. 숫자로 재촉하지 않고, 화면 가장자리를 도는 바늘땀으로 시간을 보여 준다. */
export function Doing({ s, night, nav, onSewn }: { s: State; night: boolean; nav: Nav; onSewn: (x: Sewn) => void }) {
  const a = s.active!
  const step = a.thing.steps[a.level]
  const max = a.thing.steps.length - 1
  const [now, setNow] = useState(Date.now())
  const [show, setShow] = useState(false)
  const [rain, setRain] = useState(false)
  const [back, setBack] = useState(false)
  const [flip, setFlip] = useState<'off' | 'ready' | 'down'>('off')
  const rang = useRef(false)
  const total = a.mins * MIN, gone = now - a.started
  const t = Math.min(1, gone / total)
  const over = gone >= total
  useAwake(true)

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  useEffect(() => { if (over && !rang.current && a.mins >= 0.9) { rang.current = true; sfx.time(); say('정한 시간이 됐어요.') } if (!over) rang.current = false }, [over])
  useEffect(() => { setNoise(rain); return () => setNoise(false) }, [rain])
  // 딴 데 갔다 돌아왔을 때: 무엇을 하던 중이었는지만 알려 준다
  useEffect(() => {
    let left = 0
    const f = () => { if (document.hidden) left = Date.now(); else { setNow(Date.now()); if (left && Date.now() - left > 60000) setBack(true) } }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  useEffect(() => {
    if (flip === 'off') return
    let since = 0
    return watchTilt((u) => {
      if (faceDown(u)) { since ||= Date.now(); if (Date.now() - since > 900) setFlip((f) => (f === 'ready' ? (navigator.vibrate?.(20), 'down') : f)) }
      else { since = 0; setFlip((f) => (f === 'down' ? 'ready' : f)) }
    })
  }, [flip !== 'off'])

  const end = (how: 'did' | 'bit') => { const id = finish(Date.now(), how); if (id) onSewn({ id, label: step.t, how }) }
  const about = gone < 50000 ? '방금 시작했어요' : `${Math.round(gone / MIN)}분쯤 지났어요`

  return (
    <main className={'doing' + (over ? ' over' : '')} style={dyeVars(AREAS[a.thing.area].dye, night)}>
      <Hem t={t} />
      <div className="doing-top">
        {a.mode === 'together' ? <Friend t={gone} /> : <span />}
      </div>
      <div className="doing-mid">
        <p className="meta">{back ? '돌아왔네요. 하던 건 이거예요.' : over && a.mins >= 0.9 ? '정한 시간이 됐어요' : '지금은 이것 하나만'}</p>
        <h1>{step.t}</h1>
        <button className="text" onClick={() => setShow(!show)} aria-expanded={show}>{show ? about : '시간 보기'}</button>
        {gone > HOUR && <p className="reason">한 시간 넘게 하고 있어요. 물 한 모금 마시고 이어 가도 돼요.</p>}
        {flip === 'ready' && <p className="reason">이제 폰을 엎어 두세요. 다시 들면 이 화면이 그대로 있어요.</p>}
      </div>
      <div className="acts">
        <button className="btn" onClick={() => end('did')}><Icon n="check" s={22} />했어요</button>
        <div className="pair">
          {over ? <button className="btn line" onClick={() => { extend(5); rang.current = false }}>5분 더</button>
            : <button className="btn line" onClick={() => { sfx.fold(); refold(a.level + 1) }} disabled={a.level >= max}><Icon n="fold" s={20} />더 작게</button>}
          <button className="btn line" onClick={() => end('bit')}>여기까지만</button>
        </div>
        <div className="tools">
          <button aria-pressed={a.mode === 'together'} onClick={() => setMode(a.mode === 'together' ? 'plain' : 'together')}>같이 하기</button>
          <button aria-pressed={rain} onClick={() => setRain(!rain)}>빗소리</button>
          {typeof DeviceOrientationEvent !== 'undefined' && 'ontouchstart' in window && <button aria-pressed={flip !== 'off'} onClick={async () => { if (flip !== 'off') setFlip('off'); else if (await allowMotion()) setFlip('ready') }}>폰 엎어 두기</button>}
        </div>
        <div className="tools">
          <button onClick={() => nav.go({ v: 'stuck' })}>막혔어요</button>
          <button onClick={dropActive}>없던 일로</button>
        </div>
      </div>
      {flip === 'down' && <div className="dark" />}
    </main>
  )
}

/** 화면 가장자리를 한 바퀴 도는 바늘땀 */
function Hem({ t }: { t: number }) {
  const [z, setZ] = useState({ w: innerWidth, h: innerHeight })
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => { const box = ref.current!.parentElement!; const ro = new ResizeObserver(() => setZ({ w: box.clientWidth, h: box.clientHeight })); ro.observe(box); return () => ro.disconnect() }, [])
  const i = 11, w = z.w - 2 * i, h = z.h - 2 * i, L = 2 * (w + h)
  const d = `M${i + w / 2} ${i}H${i + w}V${i + h}H${i}V${i}Z`
  return (
    <svg ref={ref} className="hem" aria-hidden="true">
      <defs><mask id="hem-m"><path d={d} stroke="#fff" strokeWidth="12" fill="none" strokeDasharray={L} strokeDashoffset={L * (1 - t)} style={{ transition: 'stroke-dashoffset 1s linear' }} /></mask></defs>
      <path d={d} className="hem-a" />
      <path d={d} className="hem-b" mask="url(#hem-m)" />
    </svg>
  )
}

const LINES = ['저도 제 것 하나 꿰매고 있을게요.', '여기 있어요. 천천히 해요.', '저도 아직 하는 중이에요.', '말 안 해도 괜찮아요. 같이 있는 거예요.', '저는 조금 삐뚤게 꿰맸어요. 그대로 두려고요.']
/** 화면 속 친구. 진짜 사람인 척하지 않는다. */
function Friend({ t }: { t: number }) {
  const line = LINES[Math.floor(t / (3 * MIN)) % LINES.length]
  return (
    <figure className="friend">
      <svg viewBox="0 0 220 150" aria-hidden="true">
        <rect x="18" y="8" width="184" height="134" fill="#f3d9a4" /><rect x="18" y="8" width="184" height="134" fill="url(#lamp)" />
        <defs><radialGradient id="lamp" cx=".72" cy=".3" r=".8"><stop offset="0" stopColor="#fff6da" /><stop offset="1" stopColor="#c98d4e" stopOpacity=".75" /></radialGradient></defs>
        <path d="M160 142V60M146 60h30l-6-20h-18z" fill="#7b4a2c" stroke="#7b4a2c" strokeWidth="3" />
        <g className="friend-b"><path d="M58 142c0-34 12-50 34-50s36 16 36 50z" fill="#4d3a66" /><circle cx="92" cy="70" r="19" fill="#e2b48f" /><path d="M72 68c-2-24 42-28 41 2-6-8-16-11-24-10-8 1-13 3-17 8z" fill="#2a2320" /></g>
        <path d="M74 122l52 4 8 16H66z" fill="#8cc0b6" /><path d="M80 128l40 3" stroke="#fff" strokeWidth="1.6" strokeDasharray="4 3" />
        <g className="friend-h"><path d="M118 104c8 4 10 12 2 18" stroke="#4d3a66" strokeWidth="11" strokeLinecap="round" fill="none" /><circle cx="118" cy="122" r="6" fill="#e2b48f" /><path d="M118 122l14-16" stroke="#fff" strokeWidth="1.6" /></g>
        <path d="M110 8v134M18 75h184" stroke="#3a2c24" strokeWidth="4" /><rect x="18" y="8" width="184" height="134" fill="none" stroke="#3a2c24" strokeWidth="7" />
      </svg>
      <figcaption>{line}<small>화면 속 친구예요. 자리만 지켜요.</small></figcaption>
    </figure>
  )
}

/** 누운 자리에서 일어서기까지. 어디서 멈춰도 거기까지가 한 조각이다. */
export function WakeFlow({ s, now, night, nav, onSewn }: { s: State; now: number; night: boolean; nav: Nav; onSewn: (x: Sewn) => void }) {
  const day = Object.values(s.days).sort((a, b) => b.last - a.last)[0]
  const [from] = useState(() => nextStand(day?.posture ?? 'bed') as 'bed' | 'sit' | 'stand')
  const list = WAKE[from]
  const [i, setI] = useState(0)
  const [last, setLast] = useState<string | null>(null)
  const cur = list[i]
  const stop = (label: string | null) => {
    nav.reset()
    if (!label) return
    const how = 'did' as const
    const at = Date.now()
    const id = addPiece(at, { thing: 'up', area: 'up', label, how })
    onSewn({ id, label, how })
  }
  const did = (label: string) => {
    sfx.tap()
    setLast(label)
    if (label === '일어나 앉기') setPosture(Date.now(), 'sit')
    if (/일어서기|걷기|가기/.test(label)) setPosture(Date.now(), 'stand')
    if (i + 1 >= list.length) stop(label)
    else { setI(i + 1); say(list[i + 1] === 'RISE' ? '천천히 앉아 보세요' : list[i + 1]) }
  }
  void now
  if (cur === 'RISE') return <Rise night={night} onDone={() => did('일어나 앉기')} onStop={() => stop(last)} />
  return (
    <Scene dye="chija" night={night} onClose={() => stop(last)} closeLabel={last ? '여기까지도 충분해요' : '나중에요'}
      foot={<button className="btn" onClick={() => did(cur)}>했어요</button>}>
      <p className="meta">{i === 0 ? '이것만요' : i + 1 === list.length ? '마지막이에요' : '좋아요, 다음은'}</p>
      <h1 key={cur} className="big in">{cur}</h1>
    </Scene>
  )
}

/** 몸을 일으키는 만큼 해가 뜬다. */
function Rise({ night, onDone, onStop }: { night: boolean; onDone: () => void; onStop: () => void }) {
  const [p, setP] = useState(0)
  const [mode, setMode] = useState<'ask' | 'tilt' | 'drag'>('ask')
  const best = useRef(0), note = useRef(-1), fin = useRef(false)
  const up = (v: number) => {
    best.current = Math.max(best.current, Math.min(1, v))
    setP(best.current)
    const k = Math.floor(best.current * 7)
    if (k > note.current) { note.current = k; sfx.rise(best.current) }
    if (best.current >= 0.995 && !fin.current) { fin.current = true; setTimeout(onDone, calmMotion() ? 200 : 1100) }
  }
  useEffect(() => {
    if (mode !== 'tilt') return
    let base: number | null = null, smooth = 0, seen = false
    const off = watchTilt((u) => {
      const q = uprightness(u)
      seen = true
      if (base === null) { base = Math.min(q, 0.35); smooth = q }
      smooth = smooth * 0.85 + q * 0.15
      up((smooth - base) / (0.78 - base))
    })
    const t = setTimeout(() => { if (!seen) setMode('drag') }, 1500)
    return () => { off(); clearTimeout(t) }
  }, [mode])
  const y0 = useRef<number | null>(null), p0 = useRef(0)
  const k = p
  return (
    <main className="rise" style={{ '--r': k } as React.CSSProperties} data-night={night || undefined}
      onPointerDown={(e) => { y0.current = e.clientY; p0.current = best.current }}
      onPointerMove={(e) => { if (y0.current !== null && e.buttons) up(p0.current + (y0.current - e.clientY) / (innerHeight * 0.55)) }}
      onPointerUp={() => { y0.current = null }}>
      <div className="rise-dawn" /><div className="rise-sun" /><div className="rise-hill" /><div className="rise-hill b" />
      <button className="ghost scene-x" onClick={onStop}><Icon n="close" /><span>여기까지도 충분해요</span></button>
      <div className="rise-t">
        <h1>{p >= 0.99 ? '해가 떴어요' : '천천히 앉아 보세요'}</h1>
        <p>{p >= 0.99 ? '오늘의 해는 방금 떴어요.' : mode === 'tilt' ? '폰을 든 채로요. 일어나는 만큼 해가 떠요.' : '앉으면서 화면을 위로 밀어요. 미는 만큼 해가 떠요.'}</p>
      </div>
      <div className="rise-f">
        {mode === 'ask' && 'ontouchstart' in window && <button className="btn" onClick={async () => setMode((await allowMotion()) ? 'tilt' : 'drag')}>몸으로 해 띄우기</button>}
        <button className={mode === 'ask' && 'ontouchstart' in window ? 'text center' : 'btn'} onClick={() => up(1)}>앉았어요</button>
      </div>
    </main>
  )
}

const LEAVE = [
  { t: '옷 갈아입기', s: '윗옷부터요.' },
  { t: '화장실 다녀오기', s: '세수나 양치는 되는 만큼만.' },
  { t: '폰, 지갑, 열쇠, 약 챙기기', s: '손으로 하나씩 만져 보세요.' },
  { t: '불이랑 가스 한 번 보기', s: '봤다는 걸 소리 내어 말하면 나중에 덜 헷갈려요.' },
  { t: '신발 신고 문 나서기', s: '빠뜨린 게 있어도 대부분 괜찮아요.' },
]
/** 나갈 준비. 목록 대신 한 가지씩, 남은 시간은 줄어드는 실로. */
export function Leave({ s, id, night, nav, onSewn }: { s: State; id: string; night: boolean; nav: Nav; onSewn: (x: Sewn) => void }) {
  const [i, setI] = useState(0)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  useAwake(true)
  const k = s.knots.find((x) => x.id === id)
  const o = k && occurrence(k, now, s.set.dayStart)
  if (!k || !o) return <Scene dye="honghwa" night={night} onClose={nav.reset} closeLabel="돌아가기"><h1 className="big">이 약속은 지나갔어요</h1></Scene>
  const left = o.leave - now, all = Math.max(1, o.leave - o.ready)
  const late = left < 0
  const go = () => {
    sfx.tap()
    if (i + 1 < LEAVE.length) { setI(i + 1); return }
    const at = Date.now(), label = `${k.title} 나서기`
    doneKnot(k.id, at)
    setPosture(at, 'out')
    nav.reset()
    onSewn({ id: addPiece(at, { thing: 'leave', area: 'light', label, how: 'did' }), label, how: 'did' })
  }
  return (
    <Scene dye="honghwa" night={night} onClose={nav.reset} closeLabel="닫기"
      foot={<><button className="btn" onClick={go}>{i + 1 === LEAVE.length ? '나왔어요' : '했어요'}</button>
        {i + 1 < LEAVE.length && <button className="text center" onClick={() => setI(i + 1)}>건너뛰기</button>}</>}>
      <div className="leave-line"><span style={{ width: Math.max(0, Math.min(100, (left / all) * 100)) + '%' }} /></div>
      <p className="meta">{late ? `나갈 시간이 ${span(-left)} 지났어요. 그래도 가면 돼요.` : `문 나서기까지 ${span(left)}`} · {clock(o.at)} {k.title}</p>
      <h1 key={i} className="big in">{LEAVE[i].t}</h1>
      <p className="lead">{LEAVE[i].s}</p>
      {late && <a className="btn line sm" href="#late" onClick={(e) => { e.preventDefault(); nav.go({ v: 'avoid', id: 'late' }) }}>늦는다고 말하기</a>}
    </Scene>
  )
}
export { begin }
