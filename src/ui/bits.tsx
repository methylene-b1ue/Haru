import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { DYES, contrast, mix, type Dye } from '../engine/dyes'

export type Go = (v: View) => void
export interface View { v: string; id?: string; key?: string; text?: string }
export interface Nav { go: Go; back: () => void; reset: () => void }

const CREAM = '#fffdf6', INK = '#1a1c1b'
/** 물감 하나로 한 면을 채울 때 쓰는 변수들. 밤에는 같은 색을 어둡게. */
export function dyeVars(dye: Dye, night: boolean): React.CSSProperties {
  let bg = DYES[dye].shades[0]
  if (dye === 'mosi') bg = night ? '#3a4058' : '#e6e6da'
  else if (night) bg = mix(bg, '#0c1020', dye === 'chija' ? 0.52 : 0.34)
  const ink = contrast(bg, CREAM) >= 4.5 ? CREAM : INK
  // 보조 단추는 바탕보다 밝게. 글자가 흐려지는 색에서는 반대로 깊게 간다.
  const lift = mix(bg, ink, 0.14), soft = contrast(lift, ink) >= 4.6 ? lift : mix(bg, ink === CREAM ? '#0c0f18' : '#ffffff', 0.18)
  return { '--dye': bg, '--on': ink, '--dye-deep': mix(bg, '#0c0f18', 0.24), '--dye-soft': soft } as React.CSSProperties
}

const I: Record<string, ReactNode> = {
  pocket: <><path d="M4 6h16v7a8 8 0 0 1-16 0z" /><path d="M8 10l4 3.5L16 10" /></>,
  needle: <><path d="M20 4L6 18" /><path d="M18.2 7.8l-2-2" /><path d="M6 18c-3 3 1 4 3 2s3-1 4 0" /></>,
  knot: <><path d="M3 12c4-7 9-7 9 0s5 7 9 0" /><path d="M3 12c4 7 9 7 9 0s5-7 9 0" /></>,
  menu: <path d="M4 8h16M4 16h16" />,
  back: <path d="M14 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  fold: <><path d="M5 12h14" strokeDasharray="2.4 2.4" /><path d="M12 3v5M9.5 6L12 8.5 14.5 6M12 21v-5M9.5 18L12 15.5 14.5 18" /></>,
  other: <><path d="M5 9h11a4 4 0 0 1 0 8H9" /><path d="M8 6L5 9l3 3" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  share: <><path d="M12 15V4M8 7.5L12 3.5l4 4" /><path d="M5 12v8h14v-8" /></>,
  phone: <path d="M6 3h3.2l1.6 4.4-2 1.6a12 12 0 0 0 6.2 6.2l1.6-2L21 14.8V18a3 3 0 0 1-3.2 3A16 16 0 0 1 3 6.2 3 3 0 0 1 6 3z" />,
  text: <><path d="M4 5h16v11H11l-4.500 4V16H4z" /><path d="M8 9.500h8M8 12.500h5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  next: <path d="M10 5l7 7-7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
}
export const Icon = ({ n, s = 24 }: { n: keyof typeof I | string; s?: number }) => (
  <svg className="icon" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>
)

/** 전체 화면 쪽. 위쪽은 물감 한 색, 아래는 바탕천. */
export function Page({ title, lead, dye = 'jjok', night, onBack, children, foot, className = '' }: {
  title: string; lead?: ReactNode; dye?: Dye; night: boolean; onBack?: () => void; children?: ReactNode; foot?: ReactNode; className?: string
}) {
  const h = useRef<HTMLHeadingElement>(null)
  // 화면이 바뀌면 제목부터 읽히게 한다. 이미 입력 칸이 초점을 받았으면 뺏지 않는다.
  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body || !h.current?.closest('main')?.contains(a) || a.tagName === 'BUTTON') h.current?.focus({ preventScroll: true })
  }, [title])
  useLayoutEffect(() => { scrollTo(0, 0) }, [title])
  return (
    <main className={'page ' + className} style={dyeVars(dye, night)}>
      <header className="page-top">
        {onBack && <button className="ghost" onClick={onBack} aria-label="뒤로"><Icon n="back" /></button>}
        <h1 ref={h} tabIndex={-1}>{title}</h1>
        {lead && <p>{lead}</p>}
      </header>
      <div className="page-body">{children}</div>
      {foot && <footer className="page-foot">{foot}</footer>}
    </main>
  )
}

/** 넓은 색면 위의 한 장면(흐름 화면) */
export function Scene({ dye, night, onClose, closeLabel = '그만하기', children, foot }: { dye: Dye; night: boolean; onClose?: () => void; closeLabel?: string; children: ReactNode; foot?: ReactNode }) {
  useLayoutEffect(() => { scrollTo(0, 0) }, [])
  return (
    <main className="scene" style={dyeVars(dye, night)}>
      {onClose && <button className="ghost scene-x" onClick={onClose}><Icon n="close" /> <span>{closeLabel}</span></button>}
      <div className="scene-body">{children}</div>
      {foot && <div className="scene-foot">{foot}</div>}
    </main>
  )
}
export const say = (() => {
  let el: HTMLElement | null = null
  return (t: string) => {
    if (!el) { el = document.createElement('div'); el.className = 'sr'; el.setAttribute('aria-live', 'polite'); document.body.append(el) }
    el.textContent = ''
    requestAnimationFrame(() => { el!.textContent = t })
  }
})()

export async function copy(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true } catch {
    const a = document.createElement('textarea')
    a.value = t; a.style.cssText = 'position:fixed;opacity:0'
    document.body.append(a); a.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    a.remove()
    return ok
  }
}
/** 아티팩트처럼 내려받기가 막힌 곳에서는 바꿔 끼운다. */
export const saver: { save: (name: string, b: Blob) => Promise<boolean> } = {
  async save(name, b) {
    const f = new File([b], name, { type: b.type })
    if (/^image\//.test(b.type) && navigator.canShare?.({ files: [f] }) && /Android|iPhone|iPad/.test(navigator.userAgent)) {
      try { await navigator.share({ files: [f] }); return true } catch (e) { if ((e as Error).name === 'AbortError') return false }
    }
    const u = URL.createObjectURL(b), a = document.createElement('a')
    a.href = u; a.download = name; document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(u), 4000)
    return true
  },
}
