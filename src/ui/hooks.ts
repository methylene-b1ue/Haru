import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** 화면이 보일 때만 흐르는 시계 */
export function useNow(ms = 20000): number {
  const [now, set] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => { if (!document.hidden) set(Date.now()) }
    const id = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [ms])
  return now
}

export const calmMotion = () => document.documentElement.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches

/** 뒤로 가기로 닫히는 화면 쌓기. 주소는 건드리지 않는다. */
export function useStack<T extends { v: string }>(home: T) {
  const [stack, set] = useState<T[]>([home])
  // 화면을 다시 그리기 전에도 정확해야 한다. 한 번에 두 번 닫혀도 앱 밖으로 나가지 않도록.
  const depth = useRef(1)
  // 되돌아왔을 때 보던 자리에서 이어 보게 한다
  const spot = useRef<number[]>([]), want = useRef<number | null>(null)
  useLayoutEffect(() => { if (want.current !== null) { scrollTo(0, want.current); want.current = null } }, [stack])
  useEffect(() => {
    try { history.scrollRestoration = 'manual'; history.replaceState({ d: 1 }, '') } catch { /* 틀 안에서는 막힐 수 있다 */ }
    const pop = (e: PopStateEvent) => {
      const d = Math.max(1, (e.state as { d?: number } | null)?.d ?? 1)
      if (d < depth.current) { depth.current = d; want.current = spot.current[d] ?? 0; set((s) => s.slice(0, d)) }
    }
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [])
  const cut = useCallback((to: number) => {
    const n = depth.current - to
    if (n <= 0) return
    depth.current = to
    want.current = spot.current[to] ?? 0
    set((s) => s.slice(0, to))
    try { if (((history.state as { d?: number } | null)?.d ?? 1) > to) history.go(-n) } catch { /* 무시 */ }
  }, [])
  const go = useCallback((v: T) => {
    spot.current[depth.current] = scrollY
    const d = ++depth.current
    try { history.pushState({ d }, '') } catch { /* 무시 */ }
    want.current = 0
    set((s) => [...s.slice(0, d - 1), v])
  }, [])
  const back = useCallback(() => cut(depth.current - 1 || 1), [cut])
  const reset = useCallback(() => cut(1), [cut])
  return { top: stack[stack.length - 1], depth: stack.length, go, back, reset }
}

/** 화면이 꺼지지 않게 잡아 둔다. 안 되는 기기에서는 조용히 넘어간다. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null, dead = false
    const grab = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { dead ? void l.release() : (lock = l) }).catch(() => {}) }
    grab()
    document.addEventListener('visibilitychange', grab)
    return () => { dead = true; document.removeEventListener('visibilitychange', grab); void lock?.release().catch(() => {}) }
  }, [on])
}
