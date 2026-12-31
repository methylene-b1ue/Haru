/** 받침 유무에 맞는 조사와, '-기'로 끝나는 할 일을 '-했어요'로 바꾸는 활용. */
const code = (c: string) => c.charCodeAt(0) - 0xac00
const isHan = (c: string) => { const k = code(c); return k >= 0 && k < 11172 }
const parts = (c: string) => { const k = code(c); return [Math.floor(k / 588), Math.floor((k % 588) / 28), k % 28] }
const join = (a: number, b: number, c: number) => String.fromCharCode(0xac00 + a * 588 + b * 28 + c)

export function josa(w: string, withB: string, without: string): string {
  const c = w[w.length - 1] ?? ''
  if (isHan(c)) return w + (parts(c)[2] ? withB : without)
  if (/[0136-8lmnr]$/i.test(c)) return w + withB
  return w + without
}

const IRR: Record<string, string> = {
  줍: '주웠', 눕: '누웠', 굽: '구웠', 돕: '도왔', 듣: '들었', 싣: '실었', 붓: '부었', 짓: '지었', 젓: '저었',
}
const LEU = new Set(['고르', '누르', '부르', '자르', '바르', '오르', '두르', '기르', '나르', '구르', '모르', '흐르'])
const SS = 20

export function past(label: string): string {
  const x = label.trim()
  if (/요$/.test(x)) return x
  if (!x.endsWith('기') || x.length < 2 || !isHan(x[x.length - 2])) return `${josa(x, '을', '를')} 했어요`
  const stem = x.slice(0, -1)
  const last = stem[stem.length - 1]
  const head = stem.slice(0, -1)
  if (LEU.has(stem.slice(-2))) {
    const c = stem[stem.length - 2]
    const [a, b] = parts(c)
    const bright = b === 0 || b === 8
    return stem.slice(0, -2) + join(a, b, 8) + (bright ? '랐' : '렀') + '어요'
  }
  if (last === '걷') return head + (/커튼|이불|빨래/.test(stem) ? '걷었어요' : '걸었어요')
  if (IRR[last]) return head + IRR[last] + '어요'
  const [a, b, c] = parts(last)
  if (c) return stem + (b === 0 || b === 2 || b === 8 ? '았어요' : '었어요')
  if (last === '하') return head + '했어요'
  const J: Record<number, number> = { 0: 0, 1: 1, 4: 4, 5: 5, 6: 6, 8: 9, 11: 10, 13: 14, 20: 6 }
  if (b === 18) {
    // ㅡ 탈락: 모으-, 담그-, 쓰-, 끄-
    const pv = head && isHan(head[head.length - 1]) ? parts(head[head.length - 1])[1] : -1
    const bright = last !== '쓰' && last !== '끄' && (pv === 0 || pv === 8)
    return head + join(a, bright ? 0 : 4, SS) + '어요'
  }
  if (J[b] !== undefined) return head + join(a, J[b], SS) + '어요'
  return stem + '었어요'
}
