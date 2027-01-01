import { useEffect, useMemo, useState } from 'react';
import type { Sky, State, Task } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { add, clock, dayDiff, dayOf, diff, hhmm, lifeDay, span, weekday, when } from '../../shared/time.ts';
import { SKY, nextEvent, plan, share, skyOf } from '../../shared/plan.ts';
import { factor, real } from '../../shared/calibrate.ts';
import { josa, nextMove } from '../../shared/breakdown.ts';
import { act, get, go, now as nowOf, setX, toast, useSnap } from '../store.ts';
import { THING, THING_NAME } from '../../shared/scene.ts';
import type { View } from '../view.ts';
import { Btn, Icon, openSheet, SkyIcon } from '../ui.tsx';

export const SKIES: Sky[] = ['clear', 'cloud', 'grey', 'rain', 'fog'];
/** 내 기록으로 보정한 시간 */
export const minutesOf = (s: State, t: Task, size: 'tiny' | 'base'): number => (size === 'tiny' ? t.tiny.min : real(share(t, 'base'), factor(s.days, t.cat)));

export function begin(t: Task, size: 'tiny' | 'base'): void {
  go((s, now) => A.start(s, t, size, size === 'tiny' ? Math.max(2, t.tiny.min) : minutesOf(s, t, 'base'), now));
  location.hash = '#focus';
}
export function pickSky(k: Sky): void {
  go((s, now) => [A.setSky(s, k, now)]);
  toast(SKY[k].say);
}

export function SkyPicker({ onPick }: { onPick?: () => void }) {
  const { s, now } = useSnap();
  const on = s.days[lifeDay(now, s.me)]?.sky;
  return (
    <div className="skies" role="group" aria-label="마음 날씨">
      {SKIES.map((k) => (
        <button type="button" key={k} aria-pressed={on === k} onClick={() => (pickSky(k), onPick?.())}>
          <SkyIcon k={k} size={44} />
          <span>{SKY[k].name}</span>
        </button>
      ))}
    </div>
  );
}

function Head() {
  const { s, now } = useSnap();
  const date = lifeDay(now, s.me);
  const sky = s.days[date]?.sky;
  const p = useMemo(() => plan(s, now), [s, now]);
  const e = nextEvent(p, now);
  const news = s.finds.filter((f) => !f.del && f.state === 'new').length;
  return (
    <header className="now-h">
      <div>
        <p className="date">{+date.slice(5, 7)}월 {+date.slice(8)}일 {weekday(date)}요일</p>
        {e ? (
          <a className="next" href="#day">
            {e.start > now ? <><b>{hhmm(e.start)}</b> {e.title} <span>{span(diff(now, e.start))} 뒤</span></> : <><b>지금</b> {e.title}</>}
          </a>
        ) : news > 0 && sky !== 'fog' ? (
          <a className="next" href="#care">챙길 것 {news}개를 찾아뒀어요</a>
        ) : null}
      </div>
      <div className="now-hb">
        {sky && <Btn look="icon" aria-label={`마음 날씨 ${SKY[sky].name}, 바꾸기`} onClick={() => openSheet({ k: 'sky' })}><SkyIcon k={sky} size={30} /></Btn>}
        <a className="btn icon" href="#settings" aria-label="설정"><Icon n="gear" /></a>
      </div>
    </header>
  );
}

function TaskCard({ v }: { v: Extract<View, { k: 'task' }> }) {
  const { s, now, x } = useSnap();
  const { t, p } = v;
  const sky = skyOf(s.days[lifeDay(now, s.me)]);
  const size = p.one?.id === t.id ? p.one.size : t.size ?? 'base';
  const mv = nextMove(t, size);
  const full = minutesOf(s, t, 'base');
  const e = nextEvent(p, now);
  const room = e ? diff(now, e.start) : 999;
  const reason = p.one?.id === t.id ? p.one.reason : '다른 걸로 꺼냈어요';
  const rest = p.queue.filter((id) => id !== t.id && !x.skip.includes(id)).length;
  const doneSteps = t.steps.filter((y) => y.done).length;
  return (
    <section className="ground" key={t.id}>
      <p className="why">{t.mark ? `멈춘 곳: ${t.mark.t}` : reason}</p>
      <h1><button type="button" className="title" onClick={() => openSheet({ k: 'task', id: t.id })}>{size === 'tiny' ? t.tiny.t : t.title}</button></h1>
      <p className="first">
        {size === 'tiny' ? <>‘{t.title}’의 첫 동작이에요</> : <><b>{doneSteps ? `${doneSteps}단계 했어요. 다음은` : '첫 동작은'}</b> {mv.t} <i>{mv.min}분</i></>}
      </p>
      {t.cue && <p className="cue">{t.cue}</p>}
      <div className="gos">
        {size === 'tiny' ? (
          <>
            <Btn look="main" onClick={() => begin(t, 'tiny')}>{t.tiny.min}분만 시작</Btn>
            <Btn onClick={() => act(A.finish(s, t, nowOf(), { size: 'tiny', whole: false, min: t.tiny.min, est: t.tiny.min }), '한 걸로 남겼어요')}>했어요</Btn>
          </>
        ) : (
          <>
            <Btn look="main" onClick={() => begin(t, 'base')}>시작하기 <small>{span(full)}</small></Btn>
            {full > t.tiny.min + 3 && <Btn onClick={() => begin(t, 'tiny')}>{t.tiny.min}분만</Btn>}
          </>
        )}
      </div>
      {room < full && size === 'base' && <p className="note">{clock(e!.start)} 전까지 {span(Math.max(1, room - 5))} 쓸 수 있어요. 하는 데까지만요.</p>}
      <div className="quiet">
        <Btn look="text" onClick={() => openSheet({ k: 'stuck', id: t.id })}>막혔어요</Btn>
        <Btn look="text" onClick={() => openSheet({ k: 'later', id: t.id })}>나중에</Btn>
        {rest > 0 && sky !== 'fog' && <Btn look="text" onClick={() => setX({ skip: [...x.skip, t.id] })}>다른 걸로</Btn>}
      </div>
    </section>
  );
}

const SAMPLE = ['내일 3시 치과', '국가장학금 언제까지야?', '설거지해야 하는데 하기 싫다', '여권은 책상 두 번째 서랍에 있음'];

function Leave({ v }: { v: Extract<View, { k: 'leave' }> }) {
  const { now } = useSnap();
  const { t, leave } = v;
  const left = diff(now, leave);
  const [got, set] = useState<string[]>([]);
  const things = [...new Set([...(t.docs ?? []), ...(t.travel ? ['폰', '지갑', '열쇠'] : [])])];
  return (
    <section className="ground">
      <p className="why">{clock(t.at!)} {t.title}{t.place ? ` · ${t.place}` : ''}</p>
      <h1>{t.travel ? (left > 5 ? `${span(left)} 뒤에 나가요` : left >= 0 ? '지금 신발 신으면 딱 맞아요' : '지금 나가도 괜찮아요') : left > 0 ? `${span(left)} 뒤에 시작해요` : '이제 시작해요'}</h1>
      {things.length > 0 && (
        <ul className="ready">
          {things.map((d) => (
            <li key={d}><button type="button" aria-pressed={got.includes(d)} onClick={() => set(got.includes(d) ? got.filter((y) => y !== d) : [...got, d])}><i><Icon n="check" size={16} /></i>{d}</button></li>
          ))}
        </ul>
      )}
      <div className="gos">
        <Btn look="main" onClick={() => act(A.logEv(get().s, nowOf(), { type: 'start', id: t.id, title: t.title, cat: 'people' }), t.travel ? '조심히 다녀와요' : undefined)}>{t.travel ? '나왔어요' : '들어갔어요'}</Btn>
        {left < -5 && <Btn onClick={() => openSheet({ k: 'draft', kind: 'late', about: `${clock(t.at!)} ${t.title}에 조금 늦어요`, id: t.id })}>늦는다고 말하기</Btn>}
      </div>
      <div className="quiet"><Btn look="text" onClick={() => openSheet({ k: 'later', id: t.id })}>못 갈 것 같아요</Btn></div>
    </section>
  );
}

function After({ t }: { t: Task }) {
  return (
    <section className="ground">
      <p className="why">{clock(t.at!)}</p>
      <h1>{t.title}, 잘 다녀왔어요?</h1>
      <div className="gos">
        <Btn look="main" onClick={() => go((s, now) => A.finish(s, t, now), '오늘 그림에 넣었어요')}>다녀왔어요</Btn>
        <Btn onClick={() => openSheet({ k: 'later', id: t.id })}>못 갔어요</Btn>
      </div>
    </section>
  );
}

function Comeback({ v }: { v: Extract<View, { k: 'comeback' }> }) {
  const { now } = useSnap();
  const done = () => {
    go((s, n) => A.shelve(v.shelve, s, n));
    setX({ away: 0 });
  };
  return (
    <section className="ground">
      <p className="why">{v.away}일 만이네요</p>
      <h1>{v.keep.length ? `지금 꼭 봐야 할 건 ${v.keep.length}개예요` : '급한 건 하나도 없어요'}</h1>
      {v.keep.length > 0 && <ul className="plain">{v.keep.slice(0, 3).map((t) => <li key={t.id}>{t.due! < now ? <>{t.title} <b>마감이 지났어요.</b> <button type="button" className="lnk" onClick={() => openSheet({ k: 'draft', kind: 'extend', about: t.title, id: t.id })}>늦었다고 말할 글 써주기</button></> : <><b>{when(t.due!, now, false)}까지</b> {t.title}</>}</li>)}</ul>}
      {v.shelve.length > 0 && <p className="first">나머지 {v.shelve.length}개는 제가 며칠에 나눠서 다시 꺼낼게요. 밀린 게 아니라 쉬어간 거예요.</p>}
      <div className="gos"><Btn look="main" onClick={done}>좋아요, 하나만 보여줘요</Btn></div>
    </section>
  );
}

export function Ground({ v }: { v: View }) {
  const { s, now, x } = useSnap();
  const date = lifeDay(now, s.me);
  const log = s.days[date];
  // 쉬는 시간이 끝나는 순간 화면도 넘어간다
  useEffect(() => {
    if (v.k !== 'rest') return;
    const id = setInterval(() => nowOf() >= v.until && setX({ restUntil: undefined }), 2000);
    return () => clearInterval(id);
  }, [v]);
  switch (v.k) {
    case 'task':
      return <TaskCard v={v} />;
    case 'done': {
      const { d } = v;
      const [name, unit] = THING_NAME[THING[d.cat]];
      const t = s.tasks.find((y) => y.id === d.id && y.status === 'open' && !y.rep);
      const off = d.min !== undefined && d.min >= 3 && Math.abs(d.min - d.plan) >= 3;
      return (
        <section className="ground">
          <p className="why">{josa(name, '이', '가')} 한 {unit} 생겼어요</p>
          <h1>{d.tiny ? '첫 동작을 했어요' : `${d.title}, 끝`}</h1>
          <p className="first">
            {d.tiny ? '시작이 제일 어려운 부분이에요. 여기서 멈춰도 오늘 한 거예요.' : off ? `${d.plan}분으로 잡았는데 ${span(d.min!)} 걸렸어요. 다음엔 ${span(d.next!)}으로 잡아둘게요.` : '오늘 그림에 남겼어요.'}
          </p>
          <div className="gos">
            {d.tiny && t ? <Btn look="main" onClick={() => (setX({ done: undefined }), begin(t, 'base'))}>이어서 하기 <small>{span(minutesOf(s, t, 'base'))}</small></Btn> : <Btn look="main" onClick={() => setX({ done: undefined, skip: [] })}>다음 하나</Btn>}
            <Btn onClick={() => go((q, n) => (setX({ done: undefined, restUntil: add(n, 10) }), A.rest(q, n, 10)))}>10분 쉬기</Btn>
          </div>
          {d.tiny && t && <div className="quiet"><Btn look="text" onClick={() => setX({ done: undefined, skip: [] })}>여기까지 할래요</Btn></div>}
        </section>
      );
    }
    case 'leave':
      return <Leave v={v} />;
    case 'after':
      return <After t={v.t} />;
    case 'comeback':
      return <Comeback v={v} />;
    case 'sky':
      return (
        <section className="ground">
          <h1>{s.me.name ? `${s.me.name}님, ` : ''}오늘 마음 날씨는 어때요?</h1>
          <p className="first">기운에 맞춰 오늘 할 일을 줄여둘게요.</p>
          <SkyPicker />
          <div className="quiet"><Btn look="text" onClick={() => setX({ noSky: date })}>오늘은 안 고를래요</Btn></div>
        </section>
      );
    case 'rest':
      return (
        <section className="ground">
          <p className="why">{clock(v.until)}까지</p>
          <h1>쉬는 중이에요</h1>
          <p className="first">쉬는 것도 오늘 그림에 들어가요. 시간이 되면 하나만 다시 보여줄게요.</p>
          <div className="gos"><Btn onClick={() => setX({ restUntil: undefined })}>이제 괜찮아요</Btn><Btn look="text" onClick={() => setX({ restUntil: add(v.until, 10) })}>10분 더</Btn></div>
        </section>
      );
    case 'night':
      return (
        <section className="ground">
          <p className="why">오늘이 저물고 있어요</p>
          <h1>{log?.ev.length ? '오늘 그림이 다 됐어요' : '오늘도 하나의 풍경이에요'}</h1>
          <p className="first">머리에 남은 것만 맡기고 눕기로 해요. 2분이면 돼요.</p>
          <div className="gos"><a className="btn main" href="#night">하루 닫기</a></div>
        </section>
      );
    case 'closed':
      return (
        <section className="ground">
          <h1>오늘은 여기까지</h1>
          <p className="first">남은 건 제가 들고 있을게요. 잘 자요.</p>
          <div className="quiet"><Btn look="text" onClick={() => act(A.touch(log!, { closed: undefined }))}>아직 안 자요</Btn></div>
        </section>
      );
    case 'enough':
      return (
        <section className="ground">
          <p className="why">오늘 {v.did}가지</p>
          <h1>{v.left ? '오늘 담은 만큼 했어요' : '꺼낼 게 없어요. 쉬어도 돼요'}</h1>
          <p className="first">{v.left ? '여기서 멈춰도 내일이 밀리지 않아요.' : '내일 것은 내일 아침에 꺼낼게요.'}</p>
          <div className="gos">
            <Btn look="main" onClick={() => go((q, n) => (setX({ restUntil: add(n, 30) }), A.rest(q, n, 30)))}>쉴래요</Btn>
            {v.left > 0 && <Btn onClick={() => setX({ more: date, skip: [] })}>하나 더</Btn>}
          </div>
        </section>
      );
    default: {
      const skipped = x.skip.length > 0;
      return (
        <section className="ground">
          <h1>{skipped ? '다른 건 다 넘겨봤어요' : '머릿속에 있는 걸 아무거나 던져주세요'}</h1>
          {skipped ? (
            <div className="gos"><Btn look="main" onClick={() => setX({ skip: [] })}>처음부터 다시 볼게요</Btn></div>
          ) : (
            <>
              <p className="first">할 일이든 약속이든 걱정이든, 나누고 챙기는 건 제가 할게요.</p>
              <div className="samples">{SAMPLE.map((t) => <button type="button" key={t} onClick={() => openSheet({ k: 'capture', text: t })}>{t}</button>)}</div>
            </>
          )}
        </section>
      );
    }
  }
}

export function Now({ v }: { v: View }) {
  return (
    <div className="now">
      <Head />
      <Ground v={v} />
    </div>
  );
}
export const dueSay = (t: Task, now: string): string => {
  if (t.at) return when(t.at, now);
  if (!t.due) return '';
  const d = dayDiff(dayOf(now), dayOf(t.due));
  return d < 0 ? `${-d}일 지났어요` : `${when(t.due, now)}까지`;
};
