import { get } from '../engine/store'

/** 소리는 모두 그 자리에서 만든다. 뜯는 소리는 줄을 튕기는 모형(Karplus–Strong)으로 가야금에 가깝게. */
let ctx: AudioContext | null = null
function ac(): AudioContext | null {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); return ctx } catch { return null }
}
const cache = new Map<number, AudioBuffer>()
function pluckBuf(c: AudioContext, f: number): AudioBuffer {
  const hit = cache.get(f)
  if (hit) return hit
  const sr = c.sampleRate, n = Math.round(sr / f), len = Math.round(sr * 1.6)
  const b = c.createBuffer(1, len, sr), d = b.getChannelData(0)
  const ring = Float32Array.from({ length: n }, () => Math.random() * 2 - 1)
  for (let i = 1; i < n; i++) ring[i] = ring[i] * 0.45 + ring[i - 1] * 0.55
  for (let i = 0; i < len; i++) {
    const a = i % n, v = ring[a]
    d[i] = v * Math.min(1, i / 60)
    ring[a] = (v + ring[(a + 1) % n]) * 0.4978
  }
  cache.set(f, b)
  return b
}
function pluck(f: number, at = 0, vol = 0.22) {
  const c = ac()
  if (!c) return
  const s = c.createBufferSource(), g = c.createGain()
  s.buffer = pluckBuf(c, f)
  g.gain.value = vol
  s.connect(g).connect(c.destination)
  s.start(c.currentTime + at)
}
// 평조에 가까운 다섯 음
const N = [155.6, 174.6, 207.7, 233.1, 261.6, 311.1, 349.2, 415.3]
let walk = 2
const on = () => get().set.sound
export const buzz = (p: number | number[]) => { if (get().set.haptic) try { navigator.vibrate?.(p) } catch { /* 진동이 없는 기기 */ } }

export const sfx = {
  tap() { buzz(8) },
  fold() { buzz(14); if (on()) pluck(N[Math.max(0, walk - 1)], 0, 0.1) },
  /** 조각이 꿰매질 때: 매번 조금 다른 짧은 가락 */
  sewn() {
    buzz([12, 60, 18])
    if (!on()) return
    walk = Math.max(1, Math.min(5, walk + (Math.random() < 0.5 ? -1 : 1)))
    pluck(N[walk], 0.05); pluck(N[walk + 1], 0.24, 0.18); pluck(N[walk + 2], 0.46, 0.2)
  },
  /** 정한 시간이 되었을 때: 재촉하지 않는 두 음 */
  time() { buzz([30, 120, 30]); if (on()) { pluck(N[3], 0, 0.2); pluck(N[1], 0.4, 0.18) } },
  rise(t: number) { if (on()) pluck(N[Math.min(7, Math.floor(t * 7.99))], 0, 0.12) },
  close() { if (on()) { pluck(N[4], 0, 0.16); pluck(N[2], 0.5, 0.14); pluck(N[0], 1.1, 0.16) } },
}

let noise: { stop(): void } | null = null
/** 분홍 소음(빗소리에 가까움). 켤 때만 난다. */
export function setNoise(want: boolean) {
  if (!want) { noise?.stop(); noise = null; return }
  if (noise) return
  const c = ac()
  if (!c) return
  const len = c.sampleRate * 6, b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    let p0 = 0, p1 = 0, p2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      p0 = 0.99765 * p0 + w * 0.099046; p1 = 0.963 * p1 + w * 0.2965164; p2 = 0.57 * p2 + w * 1.0526913
      d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.05
    }
    const f = Math.min(4000, len / 4) // 이음매에서 튀지 않게 겹친다
    for (let i = 0; i < f; i++) d[i] = d[i] * (i / f) + d[len - f + i] * (1 - i / f)
  }
  const s = c.createBufferSource(), g = c.createGain()
  s.buffer = b; s.loop = true; s.loopEnd = (len - 4000) / c.sampleRate
  g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.5, c.currentTime + 1.5)
  s.connect(g).connect(c.destination); s.start()
  noise = { stop() { g.gain.linearRampToValueAtTime(0, c.currentTime + 0.6); s.stop(c.currentTime + 0.7) } }
}
