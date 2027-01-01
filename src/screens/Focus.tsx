import { useEffect, useRef, useState } from 'react';
import type { Task } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { nextMove } from '../../shared/breakdown.ts';
import { factor, real } from '../../shared/calibrate.ts';
import { share } from '../../shared/plan.ts';
import { epochIn, span } from '../../shared/time.ts';
import { act, api, get, go, now, setX, useSnap } from '../store.ts';
import { AMB, chime, play, type Amb } from '../sound.ts';
import { Btn, Icon, openSheet, closeAll, Sheet } from '../ui.tsx';

type F = NonNullable<ReturnType<typeof get>['s']['live']['focus']>;
export const startedAt = (f: F): number => f.ms ?? epochIn(get().s.me.tz, f.start);
/** 지나온 정도. 1초마다 새로 잰다 */
export function useProgress(): { p: number; left: number; over: boolean } {
  const f = useSnap().s.live.focus;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!f) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [f]);
  if (!f) return { p: 0, left: 0, over: false };
  const gone = (Date.now() - startedAt(f)) / 60000;
  return { p: Math.min(1, gone / f.plan), left: Math.max(0, f.plan - gone), over: gone >= f.plan };
}

/** 끝내고 그림에 남긴다 */
export function finishFocus(t: Task, tiny: boolean): void {
  const { s } = get();
  const f = s.live.focus;
  const gone = f ? Math.max(1, Math.round((Date.now() - startedAt(f)) / 60000)) : undefined;
  // 켜둔 채 잊은 시간은 기록으로 삼지 않는다
  const min = gone !== undefined && f && gone <= f.plan * 3 + 30 ? gone : undefined;
  const est = tiny ? t.tiny.min : share(t, 'base');
  act(A.finish(s, t, now(), { min, est, size: f?.size ?? 'base', whole: !tiny }), tiny ? '첫 동작을 남겼어요' : '오늘 그림에 넣었어요');
  setX({ done: { id: t.id, title: t.title, cat: t.cat, tiny, min, plan: f?.plan ?? est, next: real(est, factor(get().s.days, t.cat)) } });
  location.hash = '#now';
}

export function Focus({ over, left }: { over: boolean; left: number }) {
  const { s, link } = useSnap();
  const f = s.live.focus!;
  const t = s.tasks.find((x) => x.id === f.id);
  const [show, setShow] = useState(false);
  const [amb, setAmb] = useState<Amb | null>(null);
  const [pick, setPick] = useState(false);
  const [others, setOthers] = useState(0);
  const rung = useRef(over);
  useEffect(() => {
    if (over && !rung.current) {
      rung.current = true;
      if (s.me.sound) chime();
    }
    if (!over) rung.current = false;
  }, [over, s.me.sound]);
  useEffect(() => () => play(null), []);
  // 같은 시간에 집중 중인 사람이 정말 있을 때만 알려준다
  useEffect(() => {
    if (link !== 'on') return;
    const ping = () => void api<{ n: number }>('/api/me/with', { on: true }).then((r) => setOthers(r.n), () => {});
    ping();
    const id = setInterval(ping, 45_000);
    return () => {
      clearInterval(id);
      void api('/api/me/with', { on: false }).catch(() => {});
    };
  }, [link]);
  if (!t) {
    return (
      <div className="now focus"><section className="ground"><h1>{f.title}</h1><div className="gos"><Btn look="main" onClick={() => act(A.dropFocus(s))}>닫기</Btn></div></section></div>
    );
  }
  const tiny = f.size === 'tiny';
  const step = tiny ? null : t.steps.find((x) => !x.done);
  const nextUp = step ? t.steps.filter((x) => !x.done)[1] : undefined;
  const mv = nextMove(t, f.size);
  const sound = (k: Amb | null) => {
    setAmb(k);
    play(k);
    setPick(false);
  };
  return (
    <div className="now focus">
      <header className="now-h">
        <div>
          <p className="date">{t.title}</p>
          <button type="button" className="next" aria-pressed={show} onClick={() => setShow(!show)}>
            {over ? '해가 넘어갔어요' : show ? <><b>{left < 1 ? '1분 안쪽' : span(Math.ceil(left))}</b> 남았어요</> : '해가 지면 끝이에요'}
          </button>
          {others > 0 && <p className="with">지금 다른 {others}명도 각자 일하고 있어요</p>}
        </div>
      </header>
      <section className="ground" key={step?.id ?? 'end'}>
        {over ? (
          <>
            <p className="why">{span(f.plan)} 지났어요</p>
            <h1>여기까지만 해도 충분해요</h1>
            <div className="gos">
              <Btn look="main" onClick={() => finishFocus(t, tiny)}>{tiny ? '했어요' : '다 끝났어요'}</Btn>
              <Btn onClick={() => act(A.touch(s.live, { focus: { ...f, plan: Math.ceil((Date.now() - startedAt(f)) / 60000) + 10 } }))}>10분 더</Btn>
            </div>
            <div className="quiet"><Btn look="text" onClick={() => openSheet({ k: 'pause' })}>여기까지 하고 나중에 잇기</Btn></div>
          </>
        ) : (
          <>
            <p className="why">{tiny ? '이것만 하면 돼요' : step ? `${t.steps.length}단계 중 ${t.steps.indexOf(step) + 1}번째` : '마지막까지 왔어요'}</p>
            <h1>{tiny || step ? mv.t : '다 했나요?'}</h1>
            {t.cue && !t.steps.some((x) => x.done) && <p className="cue">{t.cue}</p>}
            <div className="gos">
              {tiny || !step ? (
                <Btn look="main" onClick={() => finishFocus(t, tiny)}>{tiny ? '했어요' : '끝냈어요'}</Btn>
              ) : (
                <Btn look="main" onClick={() => act(A.stepDone(t, step.id, now()))}>했어요</Btn>
              )}
              {!tiny && step && <Btn onClick={() => finishFocus(t, false)}>다 끝났어요</Btn>}
            </div>
            <p className="note">{nextUp ? `그다음은 ${nextUp.t}` : step ? '이게 마지막 단계예요' : '아니라면 더 해도 돼요'}</p>
          </>
        )}
        {pick && (
          <div className="amb" role="group" aria-label="곁에 둘 소리">
            {AMB.map((x) => <button type="button" key={x.k} className="chip" aria-pressed={amb === x.k} onClick={() => sound(amb === x.k ? null : x.k)}>{x.t}</button>)}
          </div>
        )}
      </section>
      <nav className="tools" aria-label="집중하는 동안">
        <button type="button" onClick={() => openSheet({ k: 'capture' })}><Icon n="pen" />딴생각 맡기기</button>
        <button type="button" aria-expanded={pick} onClick={() => (amb ? sound(null) : setPick(!pick))}><Icon n={amb ? 'mute' : 'sound'} />{amb ? '소리 끄기' : '소리'}</button>
        <button type="button" onClick={() => openSheet({ k: 'stuck', id: t.id })}><Icon n="split" />막혔어요</button>
        <button type="button" onClick={() => openSheet({ k: 'pause' })}><Icon n="pause" />멈추기</button>
      </nav>
    </div>
  );
}

/** 멈추기 전에 한 줄. 돌아왔을 때 처음부터 떠올리지 않아도 되게 */
export function PauseSheet() {
  const { s } = useSnap();
  const f = s.live.focus;
  const t = s.tasks.find((x) => x.id === f?.id);
  const at = t && nextMove(t, 'base').t;
  const [v, set] = useState('');
  if (!f || !t) return null;
  const save = (text: string) => {
    go((q, n) => A.pause(q, t, text, n), '책갈피를 꽂아뒀어요');
    closeAll(() => void (location.hash = '#now'));
  };
  return (
    <Sheet title="어디까지 했어요?" foot={<Btn look="main" onClick={() => save(v.trim() || at || '')}>책갈피 꽂고 멈추기</Btn>}>
      <p className="lead">돌아왔을 때 여기서 바로 이어갈 수 있어요. 적지 않아도 돼요.</p>
      <input className="field" value={v} onChange={(e) => set(e.target.value)} placeholder={at} aria-label="다음에 이어갈 곳" maxLength={80} />
      <Btn look="text" onClick={() => (act(A.dropFocus(s)), closeAll(() => void (location.hash = '#now')))}>그냥 그만할래요</Btn>
    </Sheet>
  );
}
