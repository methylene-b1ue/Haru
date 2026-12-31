import type { Cell, Pt } from './cloth'
import { bounds, centroid } from './cloth'
import { DYES, lum, mix } from './dyes'
import { rng } from './rng'

/** 창에서 들어오는 빛. 해의 위치에서 계산한다(sun.ts). */
export interface Light {
  /** 천 뒤의 빛 색 */
  glow: string
  /** 빛이 들지 않는 쪽 색 */
  shade: string
  /** 0 밤 … 1 한낮 */
  day: number
  /** 빛의 중심(0..1) */
  x: number
  y: number
}
export const NOON: Light = { glow: '#fffbe9', shade: '#b9c4c4', day: 1, x: 0.62, y: 0.2 }

const weaves = new Map<string, HTMLCanvasElement>()
/** 모시 결: 가로세로 실이 조금씩 굵기가 다르다. */
function weave(seed: number, px: number): HTMLCanvasElement {
  const key = seed + ':' + px
  const hit = weaves.get(key)
  if (hit) return hit
  const n = Math.round(230 * px)
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  const r = rng(seed)
  const line = (v: boolean) => {
    for (let i = 0; i < n; i += px * 1.15) {
      const slub = r()
      g.globalAlpha = 0.035 + slub ** 9 * 0.13
      g.fillStyle = r() < 0.6 ? '#2a2218' : '#ffffff'
      const w = px * (0.4 + r() * 0.45)
      v ? g.fillRect(i, 0, w, n) : g.fillRect(0, i, n, w)
    }
  }
  line(true)
  line(false)
  weaves.set(key, c)
  return c
}

const path = (g: CanvasRenderingContext2D, p: Pt[], sx: number, sy: number) => {
  g.beginPath()
  p.forEach(([x, y], i) => (i ? g.lineTo(x * sx, y * sy) : g.moveTo(x * sx, y * sy)))
  g.closePath()
}

export interface DrawOpts {
  light?: Light
  /** 방금 꿰매는 조각과 진행(0..1) */
  sewing?: { id: string; t: number }
  /** 강조할 조각 */
  focus?: string | null
  /** 화면 배율 */
  px?: number
  stitches?: boolean
}

/** 조각보를 그린다. 홈, 하루첩, 이미지 저장이 모두 이 함수 하나를 쓴다. */
export function drawCloth(g: CanvasRenderingContext2D, cells: Cell[], W: number, H: number, unitW: number, unitH: number, o: DrawOpts = {}) {
  const light = o.light ?? NOON
  const px = o.px ?? 1
  const sx = W / unitW, sy = H / unitH
  const dim = 0.74 + 0.26 * light.day
  g.save()
  // 천 뒤의 빛
  const back = g.createRadialGradient(W * light.x, H * light.y, 0, W * light.x, H * light.y, Math.hypot(W, H) * 0.95)
  back.addColorStop(0, light.glow)
  back.addColorStop(1, light.shade)
  g.fillStyle = back
  g.fillRect(0, 0, W, H)
  const seam = Math.max(1.4 * px, Math.min(W, H) * 0.0135)

  for (const c of cells) {
    const isNew = o.sewing && c.id === o.sewing.id
    const t = isNew ? o.sewing!.t : 1
    let col = DYES[c.dye].shades[c.shade]
    if (isNew) col = mix('#f4f0e4', col, Math.min(1, t * 1.6))
    col = mix('#0e1424', col, dim)
    path(g, c.poly, sx, sy)
    g.save()
    g.clip()
    // 얇은 천이라 뒤의 빛이 비친다
    g.globalAlpha = c.dye === 'mosi' ? 0.62 : 0.84
    g.fillStyle = col
    g.fill()
    // 결
    g.globalAlpha = 0.9
    const tex = g.createPattern(weave(1 + Math.floor(c.grain * 4), px), 'repeat')!
    const [cx, cy] = centroid(c.poly)
    g.translate(cx * sx, cy * sy)
    g.rotate((c.grain - 0.5) * 0.09)
    g.fillStyle = tex
    const R = Math.hypot(W, H)
    g.fillRect(-R, -R, 2 * R, 2 * R)
    g.rotate(-(c.grain - 0.5) * 0.09)
    g.translate(-cx * sx, -cy * sy)
    // 솔기: 천이 두 겹 겹친 자리는 빛이 덜 통한다
    path(g, c.poly, sx, sy)
    g.globalAlpha = 0.34
    g.lineWidth = seam * 2
    g.strokeStyle = mix(col, '#1c1408', c.dye === 'mosi' ? 0.42 : 0.55)
    g.stroke()
    g.globalAlpha = 0.5
    g.lineWidth = Math.max(0.8, 0.9 * px)
    g.strokeStyle = mix(col, '#1c1408', 0.7)
    g.stroke()
    g.restore()
    if (o.stitches !== false && c.id !== null) stitch(g, c, sx, sy, seam * 1.55, px, col, isNew ? t : 1)
    if (o.focus && c.id === o.focus) {
      path(g, c.poly, sx, sy)
      g.lineWidth = 3 * px
      g.strokeStyle = '#fffdf6'
      g.stroke()
    }
  }
  shine(g, light, W, H)
  g.restore()
}

/** 빛이 천을 통과해 번지고, 밤에는 가장자리가 어둠에 잠긴다. */
function shine(g: CanvasRenderingContext2D, light: Light, W: number, H: number) {
  const x = W * light.x, y = H * light.y, R = Math.hypot(W, H)
  g.globalCompositeOperation = 'soft-light'
  const bloom = g.createRadialGradient(x, y, 0, x, y, R * 0.7)
  bloom.addColorStop(0, `rgba(255,250,228,${0.55 + 0.25 * light.day})`)
  bloom.addColorStop(1, `rgba(20,24,40,${0.42 - 0.2 * light.day})`)
  g.fillStyle = bloom
  g.fillRect(0, 0, W, H)
  if (light.day < 0.9) {
    g.globalCompositeOperation = 'multiply'
    const k = (0.9 - light.day) / 0.75
    const dusk = g.createRadialGradient(x, y, 0, x, y, R * 0.72)
    dusk.addColorStop(0, 'rgba(255,238,206,1)')
    dusk.addColorStop(0.35, mix('#ffffff', '#c9a98f', k))
    dusk.addColorStop(1, mix('#ffffff', '#27294a', k))
    g.fillStyle = dusk
    g.fillRect(0, 0, W, H)
  }
  g.globalCompositeOperation = 'source-over'
}

function stitch(g: CanvasRenderingContext2D, c: Cell, sx: number, sy: number, inset: number, px: number, col: string, t: number) {
  const b = bounds(c.poly)
  if (Math.min(b.w * sx, b.h * sy) < inset * 5) return
  const [cx, cy] = [centroid(c.poly)[0] * sx, centroid(c.poly)[1] * sy]
  const pts = c.poly.map(([x, y]) => [x * sx, y * sy] as Pt)
  const kx = 1 - (inset * 2) / (b.w * sx), ky = 1 - (inset * 2) / (b.h * sy)
  const q = pts.map(([x, y]) => [cx + (x - cx) * kx, cy + (y - cy) * ky] as Pt)
  let len = 0
  q.forEach((p, i) => { const n = q[(i + 1) % q.length]; len += Math.hypot(n[0] - p[0], n[1] - p[1]) })
  g.save()
  g.lineCap = 'round'
  g.lineWidth = 1.15 * px
  g.strokeStyle = lum(col) > 0.42 ? 'rgba(60,44,24,.42)' : 'rgba(255,250,236,.62)'
  const dash = 4.6 * px, gap = 3.6 * px
  if (t < 1) {
    // 바늘이 지나간 만큼만
    const upto = len * t
    const arr: number[] = []
    let acc = 0
    while (acc + dash < upto) { arr.push(dash, gap); acc += dash + gap }
    arr.push(0, len * 2)
    g.setLineDash(arr)
  } else g.setLineDash([dash, gap])
  g.beginPath()
  q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.stroke()
  g.restore()
}
