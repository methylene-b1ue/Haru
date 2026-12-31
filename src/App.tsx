import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openDay, peekToday, undo, useHaru, useReady } from './engine/store'
import { sky as skyAt } from './engine/sun'
import { dayKey } from './engine/time'
import { Home, type Sewn } from './ui/Home'
import { Doing, Leave, WakeFlow } from './ui/Doing'
import { Already, Avoid, Big, Court, Pull, Song, Stuck } from './ui/Stuck'
import { Basket, Catch, KnotEdit, Knots } from './ui/Keep'
import { Album, DayView, Night } from './ui/Look'
import { Crisis, Manual, Menu, Phq9, Setup, Visit, Why } from './ui/Me'
import type { View } from './ui/bits'
import { useNow, useStack } from './ui/hooks'
import { localTick, sync } from './ui/push'

export function App() {
  const ready = useReady()
  const s = useHaru()
  const now = useNow()
  const nav = useStack<View>({ v: 'now' })
  const [sewn, setSewn] = useState<Sewn | null>(null)
  const [gone, setGone] = useState<string | null>(null)
  const key = dayKey(now, s.set.dayStart)
  const sky = useMemo(() => skyAt(now, s.set.lat, s.set.lon), [Math.floor(now / 60000), s.set.lat, s.set.lon])
  const night = sky.mode === 'night'

  useEffect(() => { if (ready) openDay(Date.now()) }, [ready, key])
  useEffect(() => { localTick() }, [now])
  useEffect(() => { if (ready) void sync().catch(() => {}) }, [ready, s.knots])
  useEffect(() => {
    const c = document.documentElement
    c.dataset.sky = sky.mode
    c.classList.toggle('calm', s.set.calm)
    c.classList.toggle('bigtext', s.set.big)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#141a2b' : '#eef0e8')
  }, [sky.mode, s.set.calm, s.set.big])

  const onSewn = useCallback((x: Sewn) => { nav.reset(); setSewn(x) }, [nav.reset])
  // 방금 꿰맨 조각은 잠깐 동안 되돌릴 수 있다
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (!sewn || last.current === sewn.id) return
    last.current = sewn.id
    setGone(sewn.id)
    const t = setTimeout(() => setGone(null), 9000)
    return () => clearTimeout(t)
  }, [sewn])

  // 홈 화면 바로가기와 다른 앱의 '공유하기'에서 들어온 경우
  useEffect(() => {
    if (!ready || !location.search) return
    const q = new URLSearchParams(location.search), go = q.get('go')
    const text = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join(' ').slice(0, 500)
    try { history.replaceState(history.state, '', location.pathname) } catch { /* 무시 */ }
    if (text) nav.go({ v: 'catch', text })
    else if (go && ['catch', 'already', 'stuck', 'crisis'].includes(go)) nav.go({ v: go })
  }, [ready])

  if (!ready || !peekToday(s, now)) return <div className="blank" />
  const v = nav.top
  const p = { s, night, nav }
  const page = () => {
    switch (v.v) {
      case 'catch': return <Catch {...p} text={v.text} />
      case 'already': return <Already {...p} onSewn={onSewn} />
      case 'stuck': return <Stuck {...p} />
      case 'wakeflow': return <WakeFlow {...p} now={now} onSewn={onSewn} />
      case 'pull': return <Pull {...p} />
      case 'big': return <Big {...p} />
      case 'avoid': return <Avoid night={night} nav={nav} id={v.id} />
      case 'song': return <Song {...p} />
      case 'court': return <Court {...p} onSewn={onSewn} />
      case 'leave': return <Leave {...p} id={v.id!} onSewn={onSewn} />
      case 'today': return <DayView {...p} sky={sky} k={v.key} />
      case 'album': return <Album {...p} />
      case 'night': return <Night {...p} sky={sky} />
      case 'menu': return <Menu {...p} />
      case 'basket': return <Basket {...p} />
      case 'knots': return <Knots {...p} />
      case 'knot': return <KnotEdit {...p} id={v.id!} />
      case 'me': return <Manual {...p} />
      case 'visit': return <Visit {...p} />
      case 'phq': return <Phq9 night={night} nav={nav} />
      case 'crisis': return <Crisis {...p} />
      case 'why': return <Why id={v.id} night={night} nav={nav} />
      case 'settings': return <Setup {...p} />
      default: return s.active ? <Doing key={s.active.started} {...p} onSewn={onSewn} /> : <Home s={s} now={Math.max(now, Date.now() - 1000)} sky={sky} nav={nav} sewn={sewn} clearSewn={() => setSewn(null)} />
    }
  }
  return (
    <>
      <div key={v.v + (v.id ?? '') + (v.key ?? '') + nav.depth} className={nav.depth > 1 ? 'view in-page' : 'view'}>{page()}</div>
      {gone && v.v === 'now' && !s.active && <button className="undo" onClick={() => { undo(); setGone(null); setSewn(null) }}>되돌리기</button>}
    </>
  )
}
