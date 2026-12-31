import type { Dye } from './dyes'
import { rng } from './rng'

/**
 * 조각보 배치.
 *
 * 규칙 하나: 천은 언제나 꽉 차 있다. 한 일이 하나면 큰 조각 하나와 흰 모시로,
 * 열이면 잘게 나뉜 천으로 — 어느 쪽이든 완성된 한 장이다. 빈칸이나 달성률은 없다.
 * 조각을 더해도 이미 꿰맨 자리는 되도록 움직이지 않는다(흰 모시를 갈라서 꿰맨다).
 */
export type Pt = [number, number]
export interface Cell {
  poly: Pt[]
  dye: Dye
  shade: number
  /** 이 칸을 만든 조각의 id. 바탕천이면 null */
  id: string | null
  /** 천마다 조금씩 다른 결의 방향 */
  grain: number
}
export interface PatchInput { id: string; dye: Dye }

export function area(p: Pt[]): number {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a / 2)
}
export function centroid(p: Pt[]): Pt {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]
}
export function bounds(p: Pt[]) {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** 볼록 다각형을 점 o를 지나고 법선이 n인 직선으로 가른다. */
export function split(poly: Pt[], o: Pt, n: Pt): [Pt[], Pt[]] {
  const side = (p: Pt) => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1]
  const half = (sign: number): Pt[] => {
    const out: Pt[] = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]
      const da = side(a) * sign, db = side(b) * sign
      if (da >= 0) out.push(a)
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db)
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    }
    return out
  }
  return [half(1), half(-1)]
}

function cut(cell: Cell, r: () => number, lo = 0.32, hi = 0.68): [Cell, Cell] {
  const b = bounds(cell.poly)
  const vertical = b.w > b.h * (0.9 + r() * 0.3)
  const t = lo + r() * (hi - lo)
  const slant = (r() - 0.5) * 0.14
  const o: Pt = [b.x + b.w * (vertical ? t : 0.5), b.y + b.h * (vertical ? 0.5 : t)]
  const n: Pt = vertical ? [1, slant] : [slant, 1]
  const [p, q] = split(cell.poly, o, n)
  return [
    { ...cell, poly: p, grain: r() },
    { ...cell, poly: q, grain: r() },
  ]
}

/** 조각 목록으로 천 한 장을 만든다. w·h는 비율만 의미가 있다. */
export function layCloth(seed: string, pieces: PatchInput[], w: number, h: number, base = 7): Cell[] {
  const r = rng(seed)
  const mosi = (poly: Pt[]): Cell => ({ poly, dye: 'mosi', shade: Math.floor(r() * 4), id: null, grain: r() })
  let cells: Cell[] = [mosi([[0, 0], [w, 0], [w, h], [0, h]])]
  const biggest = (xs: Cell[]) => xs.reduce((m, c) => (area(c.poly) * (0.75 + r() * 0.5) > area(m.poly) ? c : m), xs[0])
  for (let i = 1; i < base; i++) {
    const c = biggest(cells)
    const [a, b] = cut(c, r)
    cells = cells.flatMap((x) => (x === c ? [mosi(a.poly), mosi(b.poly)] : [x]))
  }
  const total = w * h
  for (const p of pieces) {
    const whites = cells.filter((c) => c.id === null && area(c.poly) > total * 0.018)
    const host = biggest(whites.length ? whites : cells)
    const paint = (poly: Pt[]): Cell => ({ poly, dye: p.dye, shade: Math.floor(r() * 3), id: p.id, grain: r() })
    // 흰 모시는 넉넉하면 갈라 쓰고, 작으면 통째로 물들인다. 모시가 다 떨어지면 이미 꿰맨 천을 나눈다.
    if (host.id === null && area(host.poly) < total * 0.085) {
      cells = cells.map((x) => (x === host ? paint(host.poly) : x))
    } else {
      const [a, b] = cut(host, r, 0.38, 0.62)
      const [mine, rest] = r() < 0.5 ? [a, b] : [b, a]
      cells = cells.flatMap((x) => (x === host ? [paint(mine.poly), rest] : [x]))
    }
  }
  return cells
}
