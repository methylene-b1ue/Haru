import type { Light } from './render'
import { mix } from './dyes'

const rad = Math.PI / 180
/** 해의 고도와 방위각(도). NOAA 근사식. */
export function sunPos(t: number, lat: number, lon: number): { alt: number; az: number } {
  const d = t / 86400000 + 2440587.5 - 2451545
  const g = (357.529 + 0.98560028 * d) * rad
  const q = 280.459 + 0.98564736 * d
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad
  const e = (23.439 - 0.00000036 * d) * rad
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24
  const ha = (gmst * 15 + lon) * rad - ra
  const a = lat * rad
  const alt = Math.asin(Math.sin(a) * Math.sin(dec) + Math.cos(a) * Math.cos(dec) * Math.cos(ha))
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(a) - Math.sin(a) * Math.cos(ha))
  return { alt: alt / rad, az: ((az / rad) + 360) % 360 }
}

interface Stop { alt: number; am: [string, string]; pm: [string, string]; day: number }
const STOPS: Stop[] = [
  { alt: -18, am: ['#f6c98f', '#141a33'], pm: ['#f6c98f', '#141a33'], day: 0.18 },
  { alt: -7, am: ['#d9cfd6', '#39466b'], pm: ['#f7bd84', '#2c2f52'], day: 0.36 },
  { alt: 0, am: ['#ffdcc4', '#7d92ac'], pm: ['#ffbe7c', '#75607a'], day: 0.68 },
  { alt: 10, am: ['#fff3da', '#b3c3cb'], pm: ['#ffe3b4', '#b7a197'], day: 0.92 },
  { alt: 35, am: ['#fffbec', '#c6d0cf'], pm: ['#fffaea', '#c9cfca'], day: 1 },
]

export interface Sky extends Light { mode: 'day' | 'dusk' | 'night'; morning: boolean; alt: number }

/** 지금 창으로 들어오는 빛. 시계를 보지 않아도 하루의 어디쯤인지 알 수 있게 한다. */
export function sky(t: number, lat: number, lon: number): Sky {
  const { alt, az } = sunPos(t, lat, lon)
  const morning = az < 180
  let i = STOPS.findIndex((s) => alt < s.alt)
  let a: Stop, b: Stop, k: number
  if (i === 0) { a = b = STOPS[0]; k = 0 }
  else if (i < 0) { a = b = STOPS[STOPS.length - 1]; k = 0 }
  else { a = STOPS[i - 1]; b = STOPS[i]; k = (alt - a.alt) / (b.alt - a.alt) }
  const [p, q] = morning ? [a.am, b.am] : [a.pm, b.pm]
  const night = alt < -4
  return {
    glow: mix(p[0], q[0], k), shade: mix(p[1], q[1], k), day: a.day + (b.day - a.day) * k,
    x: night ? 0.5 : Math.min(0.92, Math.max(0.08, (az - 80) / 200)),
    y: night ? 0.52 : Math.max(0.08, 0.72 - alt / 75),
    mode: alt < -4 ? 'night' : alt < 7 ? 'dusk' : 'day', morning, alt,
  }
}

/** 그날 해가 지는 시각(없으면 null). 10분 간격으로 훑은 뒤 좁힌다. */
export function sunset(t: number, lat: number, lon: number): number | null {
  const d = new Date(t); d.setHours(12, 0, 0, 0)
  let prev = d.getTime()
  for (let i = 1; i <= 72; i++) {
    const cur = prev + 600000
    if (sunPos(prev, lat, lon).alt > -0.8 && sunPos(cur, lat, lon).alt <= -0.8) {
      let lo = prev, hi = cur
      for (let j = 0; j < 8; j++) { const m = (lo + hi) / 2; sunPos(m, lat, lon).alt > -0.8 ? (lo = m) : (hi = m) }
      return Math.round(hi)
    }
    prev = cur
  }
  return null
}
