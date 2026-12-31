import { useEffect, useMemo, useRef } from 'react'
import { layCloth, type Cell } from '../engine/cloth'
import { drawCloth, type Light } from '../engine/render'
import { AREAS, type Day } from '../engine/types'
import { calmMotion } from './hooks'

export const UNIT_W = 1, UNIT_H = 1.5
export const cellsOf = (d: Pick<Day, 'key' | 'pieces'>): Cell[] => layCloth(d.key, d.pieces.map((p) => ({ id: p.id, dye: AREAS[p.area].dye })), UNIT_W, UNIT_H)

/** 오늘의 조각보. sewing이 오면 그 조각을 실제로 꿰매는 모습을 보여 준다. */
export function Cloth({ day, light, sewing, onSewn, focus, onPick, label }: {
  day: Pick<Day, 'key' | 'pieces'>; light: Light; sewing?: string | null; onSewn?: () => void; focus?: string | null; onPick?: (id: string | null) => void; label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const cells = useMemo(() => cellsOf(day), [day.key, day.pieces])
  const lk = `${light.glow}${light.shade}${light.x.toFixed(2)}${light.y.toFixed(2)}`
  useEffect(() => {
    const c = ref.current!
    let raf = 0
    const paint = (t: number) => {
      const w = c.clientWidth, h = c.clientHeight
      if (!w || !h) return
      const px = Math.min(2, devicePixelRatio || 1)
      if (c.width !== Math.round(w * px) || c.height !== Math.round(h * px)) { c.width = Math.round(w * px); c.height = Math.round(h * px) }
      drawCloth(c.getContext('2d')!, cells, c.width, c.height, UNIT_W, UNIT_H, { light, px, focus, sewing: sewing ? { id: sewing, t } : undefined })
    }
    if (sewing && !calmMotion()) {
      const t0 = performance.now(), T = 1300
      const step = (n: number) => {
        const t = Math.min(1, (n - t0) / T)
        paint(t)
        t < 1 ? (raf = requestAnimationFrame(step)) : onSewn?.()
      }
      paint(0)
      raf = requestAnimationFrame(step)
    } else { paint(1); if (sewing) onSewn?.() }
    const ro = new ResizeObserver(() => { if (!raf) paint(1) })
    ro.observe(c)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [cells, lk, sewing, focus])

  const hit = (e: React.MouseEvent) => {
    if (!onPick) return
    const b = ref.current!.getBoundingClientRect()
    const x = ((e.clientX - b.left) / b.width) * UNIT_W, y = ((e.clientY - b.top) / b.height) * UNIT_H
    const f = cells.find((c) => inside(c.poly, x, y))
    onPick(f?.id ?? null)
  }
  return <canvas ref={ref} className="cloth" role="img" aria-label={label} onClick={onPick ? hit : undefined} />
}
function inside(p: [number, number][], x: number, y: number) {
  let r = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r
  return r
}

/** 하루첩의 작은 천 */
export function Swatch({ day, light, w = 120, h = 180 }: { day: Pick<Day, 'key' | 'pieces'>; light: Light; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, px = Math.min(2, devicePixelRatio || 1)
    c.width = w * px; c.height = h * px
    drawCloth(c.getContext('2d')!, cellsOf(day), c.width, c.height, UNIT_W, UNIT_H, { light, px: px * 0.7, stitches: false })
  }, [day])
  return <canvas ref={ref} className="swatch" aria-hidden="true" />
}

/** 저장하거나 보낼 수 있는 이미지 한 장 */
export async function clothImage(day: Day, title: string, line: string, light: Light): Promise<Blob> {
  await document.fonts.ready
  const W = 1080, H = 1920, c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!
  drawCloth(g, cellsOf(day), W, H, UNIT_W, UNIT_H, { light, px: 2.6 })
  g.font = "500 44px Hahmlet, serif"
  const lines = [title, ...wrap(g, line, 760)]
  const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 88, bh = lines.length * 66 + 60
  const x = 72, y = H - bh - 110
  g.fillStyle = '#f7f6ef'; g.fillRect(x, y, bw, bh)
  g.strokeStyle = 'rgba(26,28,27,.4)'; g.lineWidth = 3; g.setLineDash([12, 9]); g.strokeRect(x + 14, y + 14, bw - 28, bh - 28)
  g.fillStyle = '#1a1c1b'; g.textBaseline = 'middle'
  lines.forEach((l, i) => { g.globalAlpha = i ? 1 : 0.7; g.fillText(l, x + 44, y + 63 + i * 66) })
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('이미지를 만들지 못했어요'))), 'image/png'))
}
function wrap(g: CanvasRenderingContext2D, t: string, max: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of t.split(' ')) { const n = cur ? cur + ' ' + w : w; if (g.measureText(n).width > max && cur) { out.push(cur); cur = w } else cur = n }
  return cur ? [...out, cur] : out
}
