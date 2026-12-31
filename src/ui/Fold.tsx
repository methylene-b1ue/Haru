import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { calmMotion } from './hooks'
import { sfx } from './sound'

export interface Folder { fold: () => void }
interface Leaf { d: number; top: number; h: number; text: string; time: string; done?: boolean }

/**
 * 접히는 카드. 윗자락이 금을 따라 앞으로 넘어오고, 뒷면에 더 작은 일이 적혀 있다.
 * 끌면 천 끝이 손가락을 그대로 따라온다. 단추로도 똑같이 접힌다.
 */
export function FoldCard({ ref, fold, style, next, onFolded, inner, children }: {
  ref?: Ref<Folder>; fold: number; style: React.CSSProperties; next: { t: string; time: string } | null; onFolded: () => void; inner: ReactNode; children: ReactNode
}) {
  const wrap = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null), leaf = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState<Leaf | null>(null)
  const [grab, setGrab] = useState(false)
  const ang = useRef(0), raf = useRef(0), busy = useRef(false)
  const pull = useRef<{ x: number; y: number; id: number; live: boolean } | null>(null)

  // 화면이 넘쳐서 스크롤이 필요한 때는 끌기를 스크롤에 양보한다
  useEffect(() => {
    const f = () => setGrab(!!next && document.documentElement.scrollHeight <= innerHeight + 2)
    f(); addEventListener('resize', f)
    return () => { removeEventListener('resize', f) }
  }, [next?.t])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const paint = (a: number) => {
    ang.current = a
    leaf.current?.style.setProperty('--a', -a + 'deg')
    wrap.current?.style.setProperty('--s', Math.sin((a * Math.PI) / 180).toFixed(3))
  }
  const open = (): number => {
    const c = card.current!, rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const h = c.offsetHeight, d = Math.min(8.6 * rem, h * 0.42)
    flushSync(() => setOn({ d, h, top: c.offsetTop, text: next!.t, time: next!.time }))
    paint(0)
    return d
  }
  const run = (to: number, ms: number, then: () => void) => {
    const from = ang.current, t0 = performance.now()
    const f = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms)), e = to > from ? k * k * (3 - 2 * k) : 1 - (1 - k) ** 3
      paint(from + (to - from) * e)
      if (k < 1) raf.current = requestAnimationFrame(f)
      else then()
    }
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(f)
  }
  const land = () => { sfx.fold(); setOn((o) => o && { ...o, done: true }); onFolded() }
  const fold1 = () => {
    if (!next || busy.current) return
    if (calmMotion()) { sfx.fold(); onFolded(); return }
    busy.current = true
    open()
    run(180, 460, land)
  }
  useImperativeHandle(ref, () => ({ fold: fold1 }))

  // 다 접힌 다음: 짧아진 카드가 새 크기로 자리를 잡고, 뒷면은 스며들듯 사라진다
  useLayoutEffect(() => {
    if (!on?.done) return
    const c = card.current!, to = c.offsetHeight
    const wide = matchMedia('(min-width: 860px) and (min-height: 560px)').matches
    const o = { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' }
    const box = leaf.current?.parentElement
    if (box) box.style.top = c.offsetTop - on.d + 'px'
    const a = wide
      ? c.animate([{ marginTop: `${on.top + on.d}px` }, { marginTop: `${c.offsetTop}px` }], o)
      : c.animate([{ minHeight: 0, height: `${on.h - on.d}px`, overflow: 'hidden' }, { minHeight: 0, height: `${to}px`, overflow: 'hidden' }], o)
    if (wide) box?.animate([{ transform: `translateY(${on.top + on.d - c.offsetTop}px)` }, { transform: 'none' }], o)
    // 3차원 자식을 납작하게 만들지 않도록 바깥 상자를 흐리게 한다
    leaf.current?.parentElement?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 340, fill: 'forwards' })
    const end = () => { setOn(null); busy.current = false }
    a.onfinish = end; a.oncancel = end
  }, [on?.done])

  const down = (e: React.PointerEvent) => { if (grab && !busy.current && e.isPrimary && !(e.target as HTMLElement).closest('input')) pull.current = { x: e.clientX, y: e.clientY, id: e.pointerId, live: false } }
  const move = (e: React.PointerEvent) => {
    const p = pull.current
    if (!p || p.id !== e.pointerId) return
    const dy = e.clientY - p.y
    if (!p.live) {
      if (dy < 9 || Math.abs(e.clientX - p.x) > dy || calmMotion()) return
      p.live = true; busy.current = true
      card.current!.setPointerCapture(e.pointerId)
      open()
    }
    const d = on?.d ?? 140
    paint((Math.acos(1 - Math.min(2, Math.max(0, dy - 9) / d)) * 180) / Math.PI)
  }
  const up = (e: React.PointerEvent) => {
    const p = pull.current
    pull.current = null
    if (!p?.live) return
    if (ang.current > 62 && e.type === 'pointerup') run(180, Math.max(120, (180 - ang.current) * 2.2), land)
    else run(0, 180, () => { setOn(null); busy.current = false })
  }

  const folding = on && !on.done
  return (
    <div className="fold" ref={wrap} style={style}>
      <section ref={card} className={'card now' + (grab ? ' grab' : '')} data-fold={Math.min(3, fold)} style={folding ? { clipPath: `inset(${on.d}px 0 0 0)` } : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {inner}
        {children}
      </section>
      {on && <div className="fold-box" style={{ top: on.top, height: on.d }} aria-hidden="true" inert>
        <i className="fold-shade" />
        <div className="fold-leaf" ref={leaf}>
          <div className="fold-front card">{on.done ? null : inner}<i /></div>
          <div className="fold-back"><p>{on.time}</p><b>{on.text}</b></div>
        </div>
      </div>}
    </div>
  )
}
