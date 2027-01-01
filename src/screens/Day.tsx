import { useMemo, useState } from 'react';
import type { Block, LT, State, Task } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { add, addDays, at, clock, dayDiff, dayOf, diff, dow, hhmm, lifeDay, minOfDay, sleepMin, span, weekday, when } from '../../shared/time.ts';
import { plan, repeatsOn } from '../../shared/plan.ts';
import { THING, type Thing } from '../../shared/scene.ts';
import { act, now as nowOf, useSnap } from '../store.ts';
import { palette } from '../art/paint.ts';
import { css } from '../art/color.ts';
import { Btn, Icon, More, openSheet } from '../ui.tsx';
import { dueSay } from './Now.tsx';
import { repSay } from './Capture.tsx';

const light = (m: number) => css(palette({ seed: 1, terrain: 'sea', month: 6, sky: 'clear', m, things: [] }).sky[2]);

/** 그 날짜에 걸린 것들 */
function onDay(s: State, d: string): { t: Task; k: 'at' | 'due' }[] {
  return s.tasks.filter((t) => !t.del && t.status === 'open').flatMap((t): { t: Task; k: 'at' | 'due' }[] => (t.at && dayOf(t.at) === d ? [{ t, k: 'at' as const }] : t.due && dayOf(t.due) === d && (t.hard || dayDiff(dayOf(t.born), d) > 0) ? [{ t, k: 'due' as const }] : t.rep && repeatsOn(t, d) && t.rep.days?.length ? [{ t, k: 'at' as const }] : []));
}

export function DayPage() {
  const { s, now } = useSnap();
  const date = lifeDay(now, s.me);
  const p = useMemo(() => plan(s, now), [s, now]);
  const log = s.days[date];
  const [sel, setSel] = useState<string | null>(null);
  const did = log?.ev.filter((e) => ['done', 'part', 'care', 'rest'].includes(e.type)) ?? [];
  const sleep = at(date, sleepMin(s.me));
  const held = p.held.map((id) => s.tasks.find((t) => t.id === id)!).filter(Boolean);
  const later = s.tasks.filter((t) => !t.del && t.status === 'open' && !t.at && !p.queue.includes(t.id) && !t.rep);
  const reps = s.tasks.filter((t) => !t.del && t.status === 'open' && t.rep);
  const week = Array.from({ length: 7 }, (_, i) => addDays(date, i));
  const nextMeet = p.blocks.find((b) => b.kind === 'event' && b.start > now);
  return (
    <div className="page">
      <header className="page-h"><h1>{+date.slice(5, 7)}월 {+date.slice(8)}일 {weekday(date)}요일</h1></header>
      <p className="lead">
        {now < sleep ? <>잠들기까지 {span(diff(now, sleep))}. {p.used > 0 ? `그중 ${span(p.used)}만 담았어요.` : '비어 있어요.'}</> : '이제 쉴 시간이에요.'}
      </p>

      <ol className="ribbon" style={{ '--l0': light(minOfDay(now)), '--l1': light((minOfDay(now) + Math.max(60, minOfDay(sleep) < minOfDay(now) ? minOfDay(sleep) + 1440 - minOfDay(now) : minOfDay(sleep) - minOfDay(now)) / 2) % 1440), '--l2': light(1300) } as React.CSSProperties}>
        {did.map((e, i) => <li key={'d' + i} className="past"><time>{hhmm(e.t)}</time><div><Glyph k={e.type === 'care' ? 'flower' : e.type === 'rest' ? 'fire' : THING[e.cat ?? 'work']} /><span>{e.title}{e.type === 'part' ? ' (첫 동작)' : ''}{e.min ? <small> {span(e.min)}</small> : null}</span></div></li>)}
        <li className="here" aria-current="time"><time>{hhmm(now)}</time><div>지금</div></li>
        {p.blocks.filter((b) => b.end > now).map((b, i, xs) => <Row key={b.kind + b.id + b.start} b={b} gap={diff(i ? xs[i - 1].end : now, b.start)} s={s} now={now} />)}
        <li className="bed" style={{ marginTop: 26 }}><time>{hhmm(sleep)}</time><div>불 끄기</div></li>
      </ol>
      {nextMeet && !s.tasks.find((t) => t.id === nextMeet.id)?.travel && <p className="note">‘{nextMeet.title}’에 가는 시간을 알려주면 나갈 때를 말해줄게요. <button type="button" className="lnk" onClick={() => openSheet({ k: 'task', id: nextMeet.id })}>정하기</button></p>}

      {s.me.meds.length > 0 && (
        <section><h2>약</h2><ul className="rows">{s.me.meds.map((m) => { const took = log?.ev.find((e) => e.type === 'care' && e.id === m.id); return <li key={m.id}><Icon n="pill" /><span className="grow"><b>{m.name}</b><small>{took ? `${hhmm(took.t)}에 먹었어요` : `${m.time} 예정`}</small></span>{!took && <Btn onClick={() => act(A.care(s, nowOf(), m.name, m.id), '적어뒀어요')}>먹었어요</Btn>}</li>; })}</ul></section>
      )}

      <section>
        <h2>이번 주</h2>
        <div className="week" role="group" aria-label="앞으로 7일">
          {week.map((d) => { const xs = onDay(s, d); return (
            <button type="button" key={d} aria-pressed={sel === d} onClick={() => setSel(sel === d ? null : d)} aria-label={`${+d.slice(8)}일 ${weekday(d)}요일, ${xs.length ? xs.length + '개' : '비어 있음'}`}>
              <span className={dow(d) === 0 ? 'sun-d' : ''}>{weekday(d)}</span><b>{+d.slice(8)}</b>
              <i>{xs.slice(0, 4).map((x, i) => <u key={i} className={x.k === 'due' && x.t.hard ? 'hard' : ''} />)}</i>
            </button>
          ); })}
        </div>
        {sel && <ul className="rows">{onDay(s, sel).map(({ t, k }) => <TaskRow key={t.id + k} t={t} now={now} />)}{!onDay(s, sel).length && <li className="none">{+sel.slice(8)}일은 비어 있어요</li>}</ul>}
      </section>

      {held.length > 0 && (
        <section><h2>오늘은 제가 들고 있을게요 <small>{held.length}</small></h2><p className="note">오늘 기운에 비해 많아서 뺀 것들이에요. 밀린 게 아니에요.</p><ul className="rows">{held.slice(0, 12).map((t) => <TaskRow key={t.id} t={t} now={now} />)}</ul></section>
      )}
      {later.length > 0 && <More label={`다음에 꺼낼 것 ${later.length}`}><ul className="rows">{later.sort((a, b) => (a.notBefore ?? '').localeCompare(b.notBefore ?? '')).map((t) => <TaskRow key={t.id} t={t} now={now} />)}</ul></More>}
      {reps.length > 0 && <More label={`늘 하는 일 ${reps.length}`}><ul className="rows">{reps.map((t) => <TaskRow key={t.id} t={t} now={now} />)}</ul></More>}
      {s.me.nudges && <Btn className="full" onClick={() => openSheet({ k: 'preview' })}><Icon n="bell" size={20} />오늘 언제 말 걸지 미리 보기</Btn>}
    </div>
  );
}
function Row({ b, gap, s, now }: { b: Block; gap: number; s: State; now: LT }) {
  const t = s.tasks.find((x) => x.id === b.id);
  const side = b.kind === 'travel' || b.kind === 'prep';
  return (
    <li className={`blk ${b.kind}`} style={{ marginTop: Math.max(6, Math.min(64, gap * 0.34)) }}>
      <time>{b.start < now ? '' : hhmm(b.start)}</time>
      {t ? (
        <button type="button" onClick={() => openSheet({ k: 'task', id: t.id })} style={{ minHeight: side ? 32 : Math.max(48, Math.min(120, 30 + b.min * 0.7)) }}>
          <b>{side ? b.title : b.size === 'tiny' ? t.tiny.t : b.title}</b>
          <small>{b.size === 'tiny' ? b.title : span(b.min)}{b.kind === 'event' && t.place ? ` · ${t.place}` : ''}{b.pinned ? ' · 정한 시각' : ''}</small>
        </button>
      ) : <div className="box"><b>{b.title}</b><small>{span(b.min)} · 캘린더</small></div>}
    </li>
  );
}
export function TaskRow({ t, now }: { t: Task; now: LT }) {
  return (
    <li><button type="button" className="row-b" onClick={() => openSheet({ k: 'task', id: t.id })}>
      <Glyph k={THING[t.cat]} />
      <span className="grow"><b>{t.title}</b><small>{t.rep ? repSay(t) : dueSay(t, now) || (t.notBefore && t.notBefore > add(now, 60) ? `${when(t.notBefore, now, false)}부터` : t.tiny.t)}</small></span>
      <Icon n="right" size={18} />
    </button></li>
  );
}
/** 그림 속 사물을 작은 기호로 */
export function Glyph({ k }: { k: Thing }) {
  const d: Record<Thing, React.ReactNode> = {
    house: <><path d="M2 10.500Q5 9.500 6.500 5h9Q17 9.500 20 10.500z" /><path d="M5 11.500h12V18H5z" opacity=".55" /></>,
    pine: <><path d="M10.200 10h1.800v9h-1.800z" opacity=".55" /><ellipse cx="11" cy="6.500" rx="7" ry="3" /><ellipse cx="6.500" cy="11" rx="4.500" ry="2" /><ellipse cx="16" cy="11.800" rx="4" ry="1.800" /></>,
    boat: <><path d="M12 2.500q6 3 6 11h-6zM10.500 5q-5 4-5 8.500h5z" /><path d="M3 15h16q-2 4-5 4H8q-3.500 0-5-4z" opacity=".55" /></>,
    lantern: <><path d="M7 17q-4-6-2-11 6-4 12 0 2 5-2 11z" /><path d="M7 18h8v1.800H7z" opacity=".55" /></>,
    stones: <><ellipse cx="11" cy="17" rx="8" ry="2.600" /><ellipse cx="11.500" cy="12" rx="5.600" ry="2.200" opacity=".7" /><ellipse cx="10.500" cy="7.700" rx="3.600" ry="1.800" /></>,
    bird: <path d="M2 12q5-1 7-1L5 3l7 7q5-1 8-2-2 3-7 4l-1 7-3-6q-3 0-7-1z" />,
    persimmon: <><circle cx="11" cy="12" r="6.500" /><path d="M11 6.500 7.500 4M11 6.500 14.500 4M11 6.500V3" stroke="currentColor" strokeWidth="1.600" opacity=".6" /></>,
    kite: <><path d="M5 2.500h11v13H5z" /><path d="M10.500 15.500q3 2-1 5" stroke="currentColor" strokeWidth="1.400" fill="none" /><circle cx="10.500" cy="9" r="2.200" fill="var(--bg)" /></>,
    flower: <><circle cx="11" cy="5.500" r="2.700" /><circle cx="6.800" cy="8.600" r="2.700" /><circle cx="15.200" cy="8.600" r="2.700" /><circle cx="8.400" cy="13" r="2.700" /><circle cx="13.600" cy="13" r="2.700" /><path d="M11 13v7" stroke="currentColor" strokeWidth="1.600" /></>,
    fire: <path d="M11 2.500q6.500 6 6.500 11a6.500 6.500 0 0 1-13 0Q4.500 10 8 7.500q1 2 2 2Q11.500 7 11 2.500z" />,
    pair: <><circle cx="7" cy="8" r="2.500" /><circle cx="15" cy="8" r="2.500" /><path d="M3 18q0-7 4-7t4 7zM11 18q0-7 4-7t4 7z" /></>,
  };
  return <svg className={`glyph g-${k}`} width="22" height="22" viewBox="0 0 22 22" fill="currentColor" aria-hidden>{d[k]}</svg>;
}
