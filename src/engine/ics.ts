import type { Knot } from './types'
import { MIN, fromLocal } from './time'

/** 매듭을 폰 달력으로 옮긴다. 앱이 꺼져 있어도, 서버가 없어도 알람이 울리게 하는 가장 확실한 길. */
const f = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`
}
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n')
/** 75옥텟마다 접는다(RFC 5545). 한글이 중간에 잘리지 않게 바이트로 센다. */
function foldLine(l: string): string {
  const enc = new TextEncoder()
  let out = '', n = 0
  for (const ch of l) {
    const b = enc.encode(ch).length
    if (n + b > 74) { out += '\r\n '; n = 1 }
    out += ch; n += b
  }
  return out
}

export function toICS(knots: Knot[], now: Date): string {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//haru//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:하루']
  for (const k of knots) {
    let start: Date
    if (k.daily) {
      const [h, m] = k.at.split(':').map(Number)
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)
      if (start < now) start.setDate(start.getDate() + 1)
    } else start = fromLocal(k.at)
    const lead = k.kind === 'appt' ? k.travel + Math.round(k.prep * 1.5) : 0
    L.push('BEGIN:VEVENT', `UID:${k.id}@haru`, `DTSTAMP:${f(now)}`, `DTSTART:${f(start)}`,
      `DTEND:${f(new Date(+start + (k.kind === 'appt' ? 60 : 10) * MIN))}`, `SUMMARY:${esc(k.title)}`)
    if (k.daily) L.push('RRULE:FREQ=DAILY')
    const alarm = (min: number, text: string) => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:-PT${min}M`, 'END:VALARM')
    if (lead) { alarm(lead, `이제 준비 시작 — ${k.title}`); if (k.travel) alarm(k.travel, `나갈 시간 — ${k.title}`) }
    else alarm(0, k.title)
    L.push('END:VEVENT')
  }
  L.push('END:VCALENDAR')
  return L.map(foldLine).join('\r\n') + '\r\n'
}
