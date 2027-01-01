import type { Day, LT, State, Task } from './types.ts';
import { add, addDays, at, clock, dayDiff, dayOf, diff, lifeDay, sleepMin, span } from './time.ts';
import { plan, prepMin } from './plan.ts';
import { startCurve } from './calibrate.ts';
import { nextMove, shrink } from './breakdown.ts';
import { daysAway } from './act.ts';

/**
 * 말 걸기 엔진.
 * 원칙: 대답이 없으면 더 크게 울리지 않고, 일을 더 작게 만든다.
 * 세 번 작아지고도 대답이 없으면 그날은 그 일을 묻지 않는다.
 */
export type NType = 'brief' | 'start' | 'event' | 'due' | 'med' | 'care' | 'focus' | 'wind' | 'bed' | 'away' | 'park' | 'find';
export interface Nudge {
  key: string;
  type: NType;
  title: string;
  body: string;
  /** 누르면 앱을 열지 않고 바로 처리되는 버튼 (최대 2개) */
  acts: { a: string; t: string }[];
  /** 대상 id */
  id?: string;
  level?: number;
  /** 누르면 열릴 화면 */
  go?: string;
}
export interface Sent {
  key: string;
  at: LT;
  type: NType;
  id?: string;
  level?: number;
}

const SOFT: NType[] = ['brief', 'start', 'care', 'wind', 'bed', 'park', 'find', 'away'];
const LADDER = [0, 25, 70];

const acted = (s: State, since: LT, until: LT, id?: string): boolean =>
  Object.values(s.days).some((d) => (!id && !!d.seen && d.seen > since && d.seen <= until) || d.ev.some((e) => e.t >= since && e.t <= until && (!id || e.id === id)));

const q = (t: string) => `‘${t}’`;

/** 말 걸기 좋은 세 시각. 세 번 연속 대답 없던 시각은 시작이 잘 되는 시간으로 옮긴다 */
export function anchors(s: State, sent: Sent[], date: Day): LT[] {
  const base = [s.me.wake + 120, 14 * 60, 19 * 60 + 30].filter((m) => m < sleepMin(s.me) - 90);
  const c = startCurve(s.days);
  const learned = Object.values(s.days).reduce((a, d) => a + d.ev.filter((e) => e.type === 'start' || e.type === 'done').length, 0) >= 10;
  return base.map((m, i) => {
    const mine = sent.filter((x) => x.type === 'start' && x.level === 0 && x.key.endsWith(`:a${i}`)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
    const deaf = mine.length === 3 && mine.every((x) => !acted(s, x.at, add(x.at, 60)));
    if (!deaf) return at(date, m);
    if (!learned) return at(date, m + 75);
    let best = Math.floor(m / 60);
    for (let h = Math.ceil(s.me.wake / 60) + 1; h < Math.min(24, sleepMin(s.me) / 60 - 1); h++) if (c[h] > c[best] && !base.some((b, j) => j !== i && Math.abs(b - h * 60) < 90)) best = h;
    return at(date, best * 60);
  });
}

export function tick(s: State, sent: Sent[], now: LT): Nudge[] {
  if (!s.me.nudges || !s.me.onboarded) return [];
  const date = lifeDay(now, s.me);
  const wake = at(date, s.me.wake);
  const sleep = at(date, sleepMin(s.me));
  const has = (k: string) => sent.some((x) => x.key === k);
  const today = sent.filter((x) => x.at >= at(date, 240));
  const out: Nudge[] = [];
  const near = (t: LT, w = 30) => now >= t && diff(t, now) < w;
  const warm = s.me.tone === 'warm';
  const log = s.days[date];
  const away = daysAway(s, now);
  const gone = away >= 2 && !log?.seen && !log?.ev.length;
  const open = s.tasks.filter((t) => !t.del && t.status === 'open');
  const quiet = now < wake || now >= add(sleep, 20);

  // ── 약속: 준비 → 출발. 조용한 시간에도 울린다
  for (const t of open) {
    if (!t.at || t.at <= now || diff(now, t.at) > 600) continue;
    if (t.travel) {
      const leave = add(t.at, -t.travel);
      const prep = add(leave, -prepMin(s));
      if (near(prep, prepMin(s)) && !has(`ev:${t.id}:${t.at}:prep`))
        out.push({ key: `ev:${t.id}:${t.at}:prep`, type: 'event', id: t.id, title: `나갈 준비할 시간이에요`, body: `${clock(leave)}에 나가면 ${q(t.title)}에 여유 있게 도착해요.`, acts: [{ a: 'ok', t: '준비할게요' }], go: '#day' });
      if (near(add(leave, -5), 15) && !has(`ev:${t.id}:${t.at}:go`))
        out.push({ key: `ev:${t.id}:${t.at}:go`, type: 'event', id: t.id, title: '지금 신발 신으면 딱 맞아요', body: `${q(t.title)} ${clock(t.at)}${t.docs?.length ? ` · 챙길 것: ${t.docs.join(', ')}` : ' · 폰, 지갑, 열쇠'}`, acts: [{ a: 'ok', t: '나가요' }], go: '#day' });
    } else if (near(add(t.at, -10), 10) && !has(`ev:${t.id}:${t.at}:soon`))
      out.push({ key: `ev:${t.id}:${t.at}:soon`, type: 'event', id: t.id, title: `10분 뒤 ${t.title}`, body: '지금 하던 건 한 줄만 남기고 멈춰도 돼요.', acts: [{ a: 'ok', t: '알겠어요' }], go: '#day' });
  }
  for (const w of s.watches)
    if (!w.del)
      for (const e of w.events ?? [])
        if (near(add(e.at, -10), 10) && !has(`cal:${e.uid}:${e.at}`)) out.push({ key: `cal:${e.uid}:${e.at}`, type: 'event', title: `10분 뒤 ${e.title}`, body: e.place ? `${e.place} · 하던 건 한 줄만 남기고 멈춰요.` : '하던 건 한 줄만 남기고 멈춰요.', acts: [{ a: 'ok', t: '알겠어요' }], go: '#day' });

  // ── 약: 먹었다고 할 때까지 세 번
  for (const m of s.me.meds) {
    const t = at(date, +m.time.slice(0, 2) * 60 + +m.time.slice(3));
    const took = log?.ev.some((e) => e.type === 'care' && e.id === m.id);
    if (took) continue;
    [0, 15, 45].forEach((d, i) => {
      if (near(add(t, d), i === 2 ? 30 : [15, 30][i]) && !has(`med:${m.id}:${date}:${i}`))
        out.push({ key: `med:${m.id}:${date}:${i}`, type: 'med', id: m.id, title: i ? `${m.name}, 아직이면 지금` : `${m.name} 시간이에요`, body: i === 2 ? '오늘 마지막으로 물어볼게요. 먹었는지 헷갈리면 더 먹지 말고 확인부터 해요.' : '물 한 모금이랑 같이요.', acts: [{ a: 'med', t: '먹었어요' }, { a: 'ok', t: '조금 뒤' }], go: '#now' });
    });
  }

  // ── 몰입 중: 예정 시간, 그리고 90분마다 몸 챙기기
  const f = s.live.focus;
  if (f) {
    const gone90 = diff(f.start, now);
    if (near(add(f.start, f.plan), 20) && !has(`fo:${f.start}:end:${f.plan}`))
      out.push({ key: `fo:${f.start}:end:${f.plan}`, type: 'focus', id: f.id, title: '해가 다 넘어갔어요', body: `${q(f.title)} ${span(f.plan)} 지났어요. 여기까지만 해도 충분해요.`, acts: [{ a: 'done', t: '끝났어요' }, { a: 'more10', t: '10분 더' }], go: '#focus' });
    const n = Math.floor(gone90 / 90);
    if (n >= 1 && n <= 4 && gone90 % 90 < 20 && !has(`fo:${f.start}:b${n}`))
      out.push({ key: `fo:${f.start}:b${n}`, type: 'focus', id: f.id, title: `${span(n * 90)}째 집중하고 있어요`, body: '물 한 모금, 화장실, 어깨 한 번. 흐름은 제가 잡고 있을게요.', acts: [{ a: 'ok', t: '마셨어요' }], go: '#focus' });
    return out;
  }
  if (quiet) return out;

  // ── 진짜 마감: 7일·3일·하루 전 낮, 당일 아침, 3시간 전
  for (const t of open) {
    if (!t.hard || !t.due || t.due <= now || (t.notBefore && t.notBefore > now)) continue;
    const d = dayDiff(date, dayOf(t.due));
    const noon = at(date, Math.max(s.me.wake + 180, 11 * 60));
    const mv = nextMove(t, 'base');
    if ([7, 3, 1].includes(d) && near(noon, 120) && !has(`due:${t.id}:${d}`))
      out.push({ key: `due:${t.id}:${d}`, type: 'due', id: t.id, title: d === 1 ? `${t.title}, 내일까지예요` : `${t.title}, ${d}일 남았어요`, body: `오늘은 ‘${mv.t}’까지만 해두면 돼요. ${mv.min}분이에요.`, acts: [{ a: 'start', t: '지금 할게요' }, { a: 'evening', t: '저녁에' }], go: '#now' });
    if (d === 0 && near(at(date, s.me.wake + 60), 180) && !has(`due:${t.id}:0`))
      out.push({ key: `due:${t.id}:0`, type: 'due', id: t.id, title: `오늘 꼭 하나, ${t.title}`, body: `${t.due.slice(11) === '23:59' ? '오늘 안에' : clock(t.due) + '까지'}. 다른 건 다 미뤄도 돼요.`, acts: [{ a: 'start', t: '지금 할게요' }, { a: 'snooze60', t: '1시간 뒤' }], go: '#now' });
    if (diff(now, t.due) <= 180 && diff(now, t.due) > 20 && !has(`due:${t.id}:h3`))
      out.push({ key: `due:${t.id}:h3`, type: 'due', id: t.id, title: `${span(diff(now, t.due))} 남았어요`, body: `${q(t.title)} 완벽하지 않아도 내면 돼요. 첫 단계: ${mv.t}`, acts: [{ a: 'start', t: '지금 할게요' }, { a: 'done', t: '이미 했어요' }], go: '#now' });
  }

  // ── 부드러운 말 걸기 (하루 상한 안에서)
  const soft = today.filter((x) => SOFT.includes(x.type));
  const lastSoft = soft.at(-1)?.at;
  const roomLeft = soft.length < s.me.budget && (!lastSoft || diff(lastSoft, now) >= 20);
  if (!roomLeft || out.some((x) => x.type !== 'med')) return out;
  const one = (n: Nudge) => (out.push(n), out);

  if (gone) {
    const k = away >= 9 ? 'b' : away >= 3 ? 'a' : '';
    const first = Object.values(s.days).map((d) => d.date).filter((d) => d < date).sort().at(-1);
    if (k && near(at(date, 11 * 60), 240) && !has(`away:${first}:${k}`))
      return one({ key: `away:${first}:${k}`, type: 'away', title: k === 'a' ? '며칠 쉬었네요, 괜찮아요' : '여기 그대로 있을게요', body: k === 'a' ? '밀린 건 제가 치워뒀어요. 돌아오면 딱 하나만 보여줄게요.' : '당분간은 꼭 챙겨야 할 마감만 알려드릴게요.', acts: [{ a: 'open', t: '하나만 볼게요' }], go: '#now' });
    return out;
  }

  // 처음 만난 날 아침은 방금 인사했으니 건너뛴다
  if (!log?.sky && lifeDay(s.me.onboarded, s.me) !== date && near(add(wake, 15), 150) && !has(`brief:${date}`)) {
    const p = plan(s, now);
    const ev = p.blocks.find((b) => b.kind === 'event' || b.kind === 'calendar');
    const hard = open.find((t) => t.hard && t.due && dayOf(t.due) === date);
    const parts = [ev && `${clock(ev.start)} ${ev.title}`, hard && `오늘까지 ${hard.title}`].filter(Boolean);
    return one({ key: `brief:${date}`, type: 'brief', title: warm ? `${s.me.name ? s.me.name + '님, ' : ''}오늘 마음 날씨는 어때요?` : '오늘 마음 날씨는?', body: parts.length ? `${parts.join(', ')}. 나머진 기운에 맞춰 줄여둘게요.` : '정해진 약속은 없어요. 기운에 맞춰 골라둘게요.', acts: [{ a: 'sky:cloud', t: '괜찮아요' }, { a: 'sky:rain', t: '힘들어요' }], go: '#now' });
  }

  const find = s.finds.filter((x) => !x.del && x.state === 'new' && x.at > (s.me.onboarded ?? '') && !has(`find:${x.id}`));
  if (find.length && !today.some((x) => x.type === 'find' && diff(x.at, now) < 600)) {
    const x = find[0];
    return one({ key: `find:${x.id}`, type: 'find', id: x.id, title: '챙겨야 할 걸 찾았어요', body: `${x.title}${x.due ? ` · ${clockDay(x.due)}까지` : ''}${find.length > 1 ? ` 외 ${find.length - 1}개` : ''}`, acts: [{ a: 'keep', t: '챙겨줘' }, { a: 'open', t: '볼게요' }], go: '#care' });
  }

  // 줄어드는 사다리: 대답이 없으면 같은 일을 더 작게
  const lad = [...today].reverse().find((x) => x.type === 'start');
  if (lad && lad.id) {
    const t = open.find((x) => x.id === lad.id);
    const lv = (lad.level ?? 0) + 1;
    const first = today.find((x) => x.type === 'start' && x.id === lad.id)!;
    if (t && lv <= 2 && !acted(s, lad.at, now) && !(t.notBefore && t.notBefore > now)) {
      const mv = shrink(t, lv);
      if (near(add(first.at, LADDER[lv]), 60) && !has(`start:${date}:${t.id}:${lv}`))
        return one({ key: `start:${date}:${t.id}:${lv}`, type: 'start', id: t.id, level: lv, title: lv === 1 ? `그럼 이만큼만: ${mv.t}` : mv.t, body: lv === 1 ? `${t.title} 전부 말고 ${mv.min}분이면 돼요.` : '이것만 해도 오늘 한 거예요. 더는 안 물어볼게요.', acts: [{ a: 'tiny', t: '했어요' }, { a: 'tomorrow', t: '내일 할래요' }], go: '#now' });
      if (diff(first.at, now) < LADDER[2] + 30) return out;
    }
  }

  const spent = new Set(today.filter((x) => x.type === 'start' && x.id).map((x) => x.id!));
  const ask = (t: Task, tag: string, size: 'tiny' | 'base', reason: string): Nudge[] => {
    const mv = nextMove(t, size);
    const cue = t.cue ? `${t.cue}, ` : '';
    return one({ key: `start:${date}:${t.id}:0:${tag}`, type: 'start', id: t.id, level: 0, title: size === 'tiny' ? mv.t : t.title, body: size === 'tiny' ? `${t.title}의 첫 동작이에요. ${mv.min}분.` : `${cue}첫 동작은 ‘${mv.t}’ ${mv.min}분. ${reason}`, acts: [{ a: 'start', t: '시작' }, { a: 'snooze60', t: '1시간 뒤' }], go: '#now' });
  };
  const p = plan(s, now);
  const busy = p.blocks.some((b) => b.kind !== 'task' && b.start <= add(now, 10) && b.end > now);
  if (!busy) {
    for (const b of p.blocks) {
      if (b.kind !== 'task' || !b.pinned || spent.has(b.id)) continue;
      const t = open.find((x) => x.id === b.id)!;
      const want = at(date, t.slot!.m < 240 && s.me.wake > 240 ? t.slot!.m + 1440 : t.slot!.m);
      if (near(want, 45)) return ask(t, 'pin', b.size ?? 'base', '정해둔 시간이에요.');
    }
    const as = anchors(s, sent, date);
    const i = as.findIndex((a, k) => near(a, 60) && !today.some((x) => x.key.endsWith(`:a${k}`)));
    if (i >= 0 && !acted(s, add(now, -45), now)) {
      const id = p.queue.find((x) => !spent.has(x));
      const t = id ? open.find((x) => x.id === id) : undefined;
      if (t && !(t.slot && p.blocks.some((b) => b.id === t.id && b.pinned))) return ask(t, `a${i}`, p.blocks.find((b) => b.id === id)?.size ?? 'tiny', '');
    }
  }

  const park = s.parks.find((x) => !x.del && x.state === 'wait' && x.until <= now && !has(`park:${x.id}`));
  if (park && now >= at(date, 12 * 60))
    return one({ key: `park:${park.id}`, type: 'park', id: park.id, title: `어제 맡긴 것, 아직 원해요?`, body: park.text, acts: [{ a: 'parkno', t: '이제 괜찮아요' }, { a: 'parkyes', t: '아직 원해요' }], go: '#care' });

  const c = s.me.care;
  const cares: [boolean, string, number, string, string, string][] = [
    [c.meal, 'meal', 12 * 60 + 40, '점심 뭐라도 먹었어요?', '바나나 하나, 편의점 김밥도 한 끼예요.', '먹었어요'],
    [c.water, 'water', 15 * 60 + 30, '물 한 컵만요', '목마른지 모르고 지나가는 시간이라서요.', '마셨어요'],
    [c.move, 'move', 17 * 60, '자리에서 한 번 일어나기', '창문 열고 숨 세 번이면 충분해요.', '했어요'],
    [c.wash, 'wash', 21 * 60, '세수만 하고 눕기', '샤워가 어려우면 물티슈도 씻은 거예요.', '했어요'],
  ];
  for (const [on, k, m, title, body, yes] of cares)
    if (on && near(at(date, m), 60) && at(date, m) < add(sleep, -30) && !has(`care:${k}:${date}`) && !log?.ev.some((e) => e.type === 'care' && e.id === k))
      return one({ key: `care:${k}:${date}`, type: 'care', id: k, title, body, acts: [{ a: `care:${k}`, t: yes }], go: '#now' });

  if (near(add(sleep, -60), 50) && !log?.closed && !has(`wind:${date}`) && (log?.ev.length || log?.sky)) {
    const tm = addDays(date, 1);
    const first = open.filter((t) => t.at && dayOf(t.at) === tm).sort((a, b) => a.at!.localeCompare(b.at!))[0];
    return one({ key: `wind:${date}`, type: 'wind', title: '오늘 그림이 다 됐어요', body: first ? `내일은 ${clock(first.at!)} ${first.title}. 가방만 현관에 두고 자요.` : '머리에 남은 건 저한테 맡기고 자요.', acts: [{ a: 'open', t: '그림 보기' }], go: '#night' });
  }
  if (s.me.hard.includes('sleep') && near(sleep, 20) && !has(`bed:${date}`))
    return one({ key: `bed:${date}`, type: 'bed', title: '불 끌 시간이에요', body: '폰을 손이 안 닿는 곳에 두는 것까지만요.', acts: [{ a: 'ok', t: '잘게요' }], go: '#night' });
  return out;
}

const clockDay = (t: LT) => `${+t.slice(5, 7)}/${+t.slice(8, 10)}`;

/** 오늘 남은 시간 동안 어떻게 말을 걸지 미리 보여준다 (감시가 아니라 약속이 되도록) */
export function preview(s: State, sent: Sent[], now: LT, step = 5): (Nudge & { at: LT })[] {
  const date = lifeDay(now, s.me);
  const end = add(at(date, sleepMin(s.me)), 15);
  const log = [...sent];
  const out: (Nudge & { at: LT })[] = [];
  const st: State = { ...s, days: { ...s.days, [date]: { ...(s.days[date] ?? { k: 'day', id: 'd' + date, u: 0, date, ev: [] }), seen: undefined } } };
  for (let t = add(now, (step - (+now.slice(14) % step)) % step); t < end; t = add(t, step))
    for (const n of tick(st, log, t)) {
      log.push({ key: n.key, at: t, type: n.type, id: n.id, level: n.level });
      if (!n.level) out.push({ ...n, at: t });
    }
  return out;
}
