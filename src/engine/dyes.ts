/**
 * 색은 모두 우리 천연 염색에서 가져왔다. 영역마다 물감 하나, 물감마다 농담 네 가지.
 * 흰 모시(소색)는 '비어 있음'이 아니라 조각을 잇는 바탕천이다.
 */
export type Dye = 'jjok' | 'ssuk' | 'chija' | 'honghwa' | 'gam' | 'somok' | 'podo' | 'mosi' | 'ok'

export const DYES: Record<Dye, { name: string; shades: [string, string, string, string] }> = {
  jjok: { name: '쪽', shades: ['#1f3f77', '#34609f', '#6f97c4', '#a9c3da'] },
  ssuk: { name: '쑥', shades: ['#4b6a3c', '#6f8f52', '#9db277', '#c5d0a3'] },
  chija: { name: '치자', shades: ['#e0a21b', '#efbe45', '#f6d47b', '#f9e5af'] },
  honghwa: { name: '홍화', shades: ['#c8385a', '#dd6480', '#eb9aa9', '#f3c6cb'] },
  gam: { name: '감', shades: ['#a9502c', '#c97443', '#dd9b6b', '#ebc3a0'] },
  somok: { name: '소목', shades: ['#8c2733', '#ad4249', '#c97a7a', '#dfadaa'] },
  podo: { name: '포도', shades: ['#4d3a66', '#725c8d', '#a08fb5', '#c9bfd5'] },
  ok: { name: '옥', shades: ['#1f6f6b', '#4a9a92', '#8cc0b6', '#bfdcd3'] },
  mosi: { name: '소색', shades: ['#f3efe2', '#e2e0d0', '#fbfaf4', '#d6d8c9'] },
}

export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
export function lum(h: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
