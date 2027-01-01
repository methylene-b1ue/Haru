import { useMemo, useState } from 'react';
import * as A from '../../shared/act.ts';
import { makeTask } from '../../shared/capture.ts';
import { THING_NAME } from '../../shared/scene.ts';
import { isCrisis } from '../../shared/capture.ts';
import { addDays, at, clock, dayOf, lifeDay } from '../../shared/time.ts';
import { score, skyOf } from '../../shared/plan.ts';
import { repeatsOn } from '../../shared/plan.ts';
import { act, get, go, now as nowOf, setX, useSnap } from '../store.ts';
import { quick } from '../brain.ts';
import { Btn, openSheet } from '../ui.tsx';
import { tally } from './Album.tsx';

/** 밤 정리: 평가하지 않는다. 그림을 보고, 머리를 비우고, 내일 하나만 정한다 */
export function Night({ step, setStep }: { step: number; setStep: (n: number) => void }) {
  const { s, now } = useSnap();
  const [text, setText] = useState('');
  const [line, setLine] = useState('');
  const [kept, setKept] = useState(0);
  const date = lifeDay(now, s.me);
  const tm = addDays(date, 1);
  const log = s.days[date];
  const xs = tally(log);
  const first = s.tasks.filter((t) => !t.del && t.status === 'open' && t.at && dayOf(t.at) === tm).sort((a, b) => a.at!.localeCompare(b.at!))[0];
  const cands = useMemo(() => s.tasks.filter((t) => !t.del && t.status === 'open' && !t.at && (!t.rep || repeatsOn(t, tm)) && (!t.notBefore || t.notBefore <= at(tm, 1200))).map((t) => score(t, at(tm, s.me.wake), skyOf())).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.t), [s.tasks, tm, s.me.wake]);
  const empty = () => {
    const v = text.trim();
    if (isCrisis(v)) return openSheet({ k: 'help' });
    if (v) {
      const t = nowOf();
      const items = quick(v, t);
      act(items.map((x) => {
        if (x.type === 'memo') return A.newMemo(x.text, t);
        if (x.type === 'park') return A.newPark(x.text, t);
        if (x.type !== 'task') return A.newMemo(x.type === 'link' ? x.url : x.text, t);
        const y = makeTask(x, t);
        // 날짜 없이 떠오른 것은 오늘 밤이 아니라 내일부터 꺼낸다
        return y.at || y.due || y.rep ? y : { ...y, notBefore: at(tm, s.me.wake) };
      }));
      setKept(items.length);
    }
    setStep(2);
  };
  const close = (id?: string) => {
    const t = id ? get().s.tasks.find((x) => x.id === id) : undefined;
    if (t) act(A.edit(t, { slot: t.rep ? t.slot : { d: tm, m: Math.min(1380, s.me.wake + 90) }, notBefore: undefined }));
    setX({ done: undefined, restUntil: undefined });
    go((q, n) => [...(q.live.focus ? [A.dropFocus(q)] : []), A.touch(A.dayLog(q, lifeDay(n, q.me)), { closed: n, line: line.trim() || undefined })]);
    location.hash = '#now';
  };
  return (
    <div className="now night">
      <section className="ground" key={step}>
        {step === 0 && (
          <>
            <p className="why">{+date.slice(5, 7)}월 {+date.slice(8)}일의 그림</p>
            <h1>{xs.length ? xs.slice(0, 3).map((x) => `${THING_NAME[x.k][0]} ${x.n}${THING_NAME[x.k][1]}`).join(', ') : '조용한 풍경 한 장'}</h1>
            <p className="first">{xs.length ? xs.flatMap((x) => x.what).slice(0, 6).join(', ') : '버틴 것도 하루예요. 빈칸이 아니라 쉬어간 날로 남겨둘게요.'}</p>
            <input className="field on-dark" value={line} onChange={(e) => setLine(e.target.value)} placeholder="한 줄 남기기 (안 써도 돼요)" aria-label="오늘 한 줄" maxLength={60} />
            <div className="gos"><Btn look="main" onClick={() => setStep(1)}>머리 비우기</Btn><Btn look="text" onClick={() => close()}>바로 잘래요</Btn></div>
          </>
        )}
        {step === 1 && (
          <>
            <h1>머리에 남은 것, 두고 가요</h1>
            <p className="first">적으면 제가 들고 있을게요. 누워서 기억하지 않아도 돼요.</p>
            <textarea className="field on-dark" rows={4} value={text} onChange={(e) => setText(e.target.value)} autoFocus aria-label="머리에 남은 것" placeholder={'내일 교수님께 메일\n우유 사기\n금요일 월세'} />
            <div className="gos"><Btn look="main" onClick={empty}>{text.trim() ? '맡기기' : '비어 있어요'}</Btn></div>
          </>
        )}
        {step === 2 && (
          <>
            <p className="why">{kept ? `${kept}개 맡았어요` : '내일'}</p>
            <h1>{first ? `내일은 ${clock(first.at!)} ${first.title}` : cands.length ? '내일 첫 하나만 골라둘까요?' : '내일은 비어 있어요'}</h1>
            {cands.length > 0 && <div className="stack dark">{cands.map((t) => <button type="button" className="pick two" key={t.id} onClick={() => close(t.id)}><b>{t.title}</b><span>{t.tiny.t}부터</span></button>)}</div>}
            <div className="quiet"><Btn look="text" onClick={() => close()}>{cands.length ? '내일 정할래요. 잘게요' : '잘게요'}</Btn></div>
          </>
        )}
      </section>
    </div>
  );
}
