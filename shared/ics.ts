import type { LT, State } from './types.ts';
import { add, addDays, at, dayOf, dow, epochIn, nowIn, toMin } from './time.ts';

const unfold = (s: string) => s.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
const text = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

interface Raw {
  p: Record<string, { v: string; a: string }>;
  ex: string[];
}
const loc = (v: string): LT => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}T${v.slice(9, 11) || '00'}:${v.slice(11, 13) || '00'}`;

/** 캘린더 구독 주소(.ics)를 읽어 앞으로 days일의 일정으로 펼친다 */
export function readIcs(src: string, tz: string, now: LT, days = 15): { uid: string; title: string; at: LT; min: number; place?: string }[] {
  const evs: Raw[] = [];
  let cur: Raw | null = null;
  let depth = 0;
  for (const l of unfold(src)) {
    if (/^BEGIN:VEVENT/i.test(l)) cur = { p: {}, ex: [] };
    else if (/^END:VEVENT/i.test(l)) {
      if (cur) evs.push(cur);
      cur = null;
    } else if (cur && /^BEGIN:/i.test(l)) depth++;
    else if (cur && /^END:/i.test(l)) depth--;
    else if (cur && !depth) {
      const m = /^([\w-]+)((?:;[^:"]*(?:"[^"]*"[^:"]*)*)?):(.*)$/.exec(l);
      if (!m) continue;
      if (m[1].toUpperCase() === 'EXDATE') cur.ex.push(...m[3].split(',').map((x) => x.slice(0, 8)));
      else cur.p[m[1].toUpperCase()] = { v: m[3], a: m[2] };
    }
  }
  const from = add(now, -60);
  const to = at(addDays(dayOf(now), days), 0);
  const over = new Set(evs.filter((e) => e.p['RECURRENCE-ID']).map((e) => e.p.UID?.v + '|' + e.p['RECURRENCE-ID'].v.slice(0, 8)));
  const out: { uid: string; title: string; at: LT; min: number; place?: string }[] = [];
  for (const e of evs) {
    const s = e.p.DTSTART;
    if (!s || /CANCELLED/i.test(e.p.STATUS?.v ?? '') || s.v.length < 15) continue; // 종일 일정은 시간을 막지 않는다
    const conv = (x: { v: string; a: string }): LT => {
      const l = loc(x.v);
      if (x.v.endsWith('Z')) return nowIn(tz, toMin(l) * 60000);
      const z = /TZID="?([^;":]+)/i.exec(x.a)?.[1];
      return z && z !== tz ? nowIn(tz, epochIn(z, l)) : l;
    };
    const st = conv(s);
    const min = e.p.DTEND ? Math.max(5, toMin(conv(e.p.DTEND)) - toMin(st)) : 60;
    const push = (t: LT) => t >= from && t < to && out.push({ uid: (e.p.UID?.v ?? st).slice(0, 80), title: text(e.p.SUMMARY?.v ?? '일정').slice(0, 80), at: t, min: Math.min(min, 1440), place: e.p.LOCATION?.v ? text(e.p.LOCATION.v).slice(0, 60) : undefined });
    const r = e.p.RRULE && Object.fromEntries(e.p.RRULE.v.split(';').map((x) => x.split('=') as [string, string]));
    if (!r) {
      push(st);
      continue;
    }
    const every = +(r.INTERVAL ?? 1);
    const until = r.UNTIL ? loc(r.UNTIL.padEnd(15, '0')).slice(0, 10) : '9999-12-31';
    const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const by = r.BYDAY?.split(',').map((x) => WD.indexOf(x.slice(-2)));
    const d0 = dayOf(st);
    const mon0 = addDays(d0, -((dow(d0) + 6) % 7));
    let n = 0;
    for (let i = 0; i < 3700; i++) {
      const d = addDays(d0, i);
      if (d > until || at(d, 0) >= to) break;
      let hit = false;
      if (r.FREQ === 'DAILY') hit = i % every === 0 && (!by || by.includes(dow(d)));
      else if (r.FREQ === 'WEEKLY') hit = Math.floor((toMin(d + 'T00:00') - toMin(mon0 + 'T00:00')) / 10080) % every === 0 && (by ? by.includes(dow(d)) : dow(d) === dow(d0));
      else if (r.FREQ === 'MONTHLY') hit = !r.BYDAY && d.slice(8) === (r.BYMONTHDAY ?? d0.slice(8)).padStart(2, '0');
      else if (r.FREQ === 'YEARLY') hit = d.slice(5) === d0.slice(5);
      if (!hit) continue;
      if (r.COUNT && ++n > +r.COUNT) break;
      if (!e.ex.includes(d.replace(/-/g, '')) && !over.has(e.p.UID?.v + '|' + d.replace(/-/g, ''))) push(d + st.slice(10));
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 200);
}

/** 하루의 약속과 진짜 마감을 다른 캘린더에서 구독할 수 있게 내보낸다 */
export function writeIcs(s: State): string {
  const esc = (x: string) => x.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
  const z = (t: LT) => new Date(epochIn(s.me.tz, t)).toISOString().replace(/[-:]|\.\d+/g, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//haru//ko', 'X-WR-CALNAME:하루', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H'];
  for (const t of s.tasks) {
    if (t.del || t.status !== 'open' || (!t.at && !(t.hard && t.due))) continue;
    const a = t.at ?? add(t.due!, -Math.min(30, t.min));
    L.push('BEGIN:VEVENT', `UID:${t.id}@haru`, `DTSTAMP:${new Date(t.u).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${z(a)}`, `DTEND:${z(t.at ? add(t.at, t.min) : t.due!)}`, `SUMMARY:${esc(t.at ? t.title : t.title + ' 마감')}`);
    const d = [t.note, t.steps.map((x) => '· ' + x.t).join('\n'), t.src?.url].filter(Boolean).join('\n');
    if (d) L.push(`DESCRIPTION:${esc(d)}`);
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:-PT${t.at ? (t.travel ?? 0) + 30 : 1440}M`, `DESCRIPTION:${esc(t.title)}`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.flatMap((l) => fold(l)).join('\r\n') + '\r\n';
}
function fold(l: string): string[] {
  const out: string[] = [];
  let cur = '';
  let n = 0;
  for (const ch of l) {
    const b = new TextEncoder().encode(ch).length;
    if (n + b > 73) {
      out.push(cur);
      cur = ' ';
      n = 1;
    }
    cur += ch;
    n += b;
  }
  out.push(cur);
  return out;
}
