import { useEffect, useMemo, useState } from 'react';
import type { LT, State, Task } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { nextMove, shrink, toSteps, uid } from '../../shared/breakdown.ts';
import { add, at, clock, dayOf, diff, hhmm, lifeDay, span, when } from '../../shared/time.ts';
import { preview } from '../../shared/nudge.ts';
import { DRAFTS, FEELINGS, THOUGHTS, WHY, ifThen, type Why } from '../../shared/stuck.ts';
import { act, api, ApiError, get, go, hasServer, join, now as nowOf, pairWith, setX, toast, useSnap } from '../store.ts';
import { cut, writeFor } from '../brain.ts';
import { disablePush, enablePush, isIos, testPush } from '../push.ts';
import { Btn, Chips, closeAll, closeSheet, copy, Icon, More, Sheet, swapSheet, useSheets, type SheetKey } from '../ui.tsx';
import { addWatch, CaptureSheet, repSay, type Probe } from './Capture.tsx';
import { PauseSheet } from './Focus.tsx';
import { begin, dueSay, pickSky, SkyPicker } from './Now.tsx';
import { ClinicSheet, DaySheet } from './Album.tsx';

const useTask = (id: string): Task | undefined => useSnap().s.tasks.find((t) => t.id === id && !t.del);

// ── 할 일 하나 ───────────────────────────────────────────
function TaskSheet({ id }: { id: string }) {
  const t = useTask(id);
  const { s, now } = useSnap();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState('');
  useEffect(() => void (!t && closeSheet()), [t]);
  if (!t) return null;
  const put = (p: Partial<Task>, msg?: string) => act(A.edit(t, p), msg);
  const again = async () => {
    setBusy(true);
    const b = await cut(t.title, { note: t.note, done: t.steps.filter((x) => x.done).map((x) => x.t) }, s, now);
    const c = get().s.tasks.find((x) => x.id === id);
    if (c) act(A.edit(c, { steps: [...c.steps.filter((x) => x.done), ...toSteps(b.steps)], tiny: b.tiny, docs: c.docs ?? (b.docs?.length ? b.docs : undefined) }), '다시 쪼갰어요');
    setBusy(false);
  };
  const running = s.live.focus?.id === t.id;
  return (
    <Sheet
      title={t.at ? '약속' : t.rep ? '늘 하는 일' : '할 일'}
      foot={t.status !== 'open' ? <Btn look="main" onClick={() => act(A.reopen(t))}>다시 꺼내기</Btn> : t.at ? undefined : <><Btn look="main" onClick={() => closeAll(() => (running ? (location.hash = '#focus') : begin(t, 'base')))}>{running ? '하던 데로 가기' : '지금 시작'}</Btn><Btn onClick={() => swapSheet({ k: 'later', id })}>나중에</Btn></>}
    >
      <textarea className="title-in" rows={1} defaultValue={t.title} key={t.title} aria-label="이름" maxLength={120} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.title) put({ title: v }); }} />
      <p className="lead">{t.rep ? repSay(t) : dueSay(t, now) || '날짜 없음. 기운에 맞는 날 꺼내요'}{t.hard && t.due ? ' · 꼭 지킬 마감' : ''}{t.moved >= 3 ? ` · ${t.moved}번 옮겼어요` : ''}</p>
      {t.note && <p className="note">{t.note}</p>}
      {t.src?.url && <p className="src"><a href={t.src.url} target="_blank" rel="noreferrer">{t.src.name ?? '안내 페이지'} 열기<Icon n="out" size={16} /></a>{t.src.quote && <q>{t.src.quote}</q>}</p>}

      <h3>{t.at ? '가기 전에' : '쪼갠 순서'}</h3>
      <ul className="steps">
        {t.steps.map((x) => (
          <li key={x.id} className={x.done ? 'on' : ''}>
            <button type="button" role="checkbox" aria-checked={!!x.done} className="tick" onClick={() => act(A.stepDone(t, x.id, nowOf(), !x.done))}><i><Icon n="check" size={16} /></i><span>{x.t}</span><small>{x.min}분</small></button>
            <Btn look="icon" aria-label={`${x.t} 빼기`} onClick={() => put({ steps: t.steps.filter((y) => y.id !== x.id) })}><Icon n="x" size={16} /></Btn>
          </li>
        ))}
      </ul>
      <form className="add" onSubmit={(e) => { e.preventDefault(); const v = adding.trim(); if (v) put({ steps: [...t.steps, { id: uid('s'), t: v.slice(0, 60), min: 5 }] }); setAdding(''); }}>
        <input className="field" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="단계 더하기" aria-label="단계 더하기" />
        <Btn look="text" disabled={busy} onClick={() => void again()}>{busy ? '쪼개는 중' : '다시 쪼개기'}</Btn>
      </form>

      {!!t.docs?.length && <><h3>챙길 것</h3><ul className="plain">{t.docs.map((d) => <li key={d}>{d}</li>)}</ul></>}

      <h3>언제</h3>
      <When t={t} put={put} now={now} s={s} />

      {!t.at && (
        <More label="시작을 쉽게 만드는 한마디" open={!!t.cue}>
          <p className="note">“~하면 ~한다”로 정해두면 시작할 확률이 올라가요. <button type="button" className="lnk" onClick={() => closeAll(() => void (location.hash = '#why'))}>근거 보기</button></p>
          <div className="stack">
            {ifThen(t).map((x) => <button type="button" className="pick" key={x.cue} aria-pressed={t.cue === x.cue} onClick={() => put({ cue: t.cue === x.cue ? undefined : x.cue })}>{x.line}</button>)}
          </div>
        </More>
      )}
      <div className="row end">
        {t.status === 'open' && !t.at && <Btn look="text" onClick={() => { go((q, n) => A.finish(q, t, n), '오늘 그림에 넣었어요'); closeSheet(); }}>이미 했어요</Btn>}
        <Btn look="text" onClick={() => { act(A.remove(t), '지웠어요'); closeSheet(); }}>지우기</Btn>
      </div>
    </Sheet>
  );
}
function When({ t, put, now, s }: { t: Task; put: (p: Partial<Task>, m?: string) => void; now: LT; s: State }) {
  const today = lifeDay(now, s.me);
  if (t.at)
    return (
      <div className="when">
        <label>시각<input className="field" type="datetime-local" value={t.at} onChange={(e) => e.target.value && put({ at: e.target.value })} /></label>
        <label>걸리는 시간<select className="field" value={t.min} onChange={(e) => put({ min: +e.target.value })}>{[...new Set([t.min, 30, 60, 90, 120, 180])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{span(m)}</option>)}</select></label>
        <label>가는 데<select className="field" value={t.travel ?? 0} onChange={(e) => put({ travel: +e.target.value })}>{[...new Set([t.travel ?? 0, 0, 10, 20, 30, 40, 60, 90, 120])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? span(m) : '안 나감'}</option>)}</select></label>
      </div>
    );
  if (t.rep)
    return (
      <div className="when">
        <div className="chips" role="group" aria-label="요일">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => { const ds = t.rep!.days?.length ? t.rep!.days : [0, 1, 2, 3, 4, 5, 6]; const on = ds.includes(d); return <button type="button" key={d} className="chip" aria-pressed={on} onClick={() => { const n = on ? ds.filter((x) => x !== d) : [...ds, d]; if (n.length) put({ rep: { days: n.length === 7 ? undefined : n.sort() } }); }}>{'일월화수목금토'[d]}</button>; })}
        </div>
        <label>시각<input className="field" type="time" value={t.slot ? hm(t.slot.m) : ''} onChange={(e) => put({ slot: e.target.value ? { d: '', m: toM(e.target.value) } : undefined })} /></label>
        <Btn look="text" onClick={() => put({ rep: undefined, slot: undefined })}>반복 끄기</Btn>
      </div>
    );
  return (
    <div className="when">
      <label>마감<input className="field" type="date" value={t.due ? dayOf(t.due) : ''} onChange={(e) => put({ due: e.target.value ? at(e.target.value, 1439) : undefined, ...(e.target.value ? {} : { hard: undefined }) })} /></label>
      <label>할 시각<input className="field" type="time" value={t.slot?.d === today ? hm(t.slot.m) : ''} onChange={(e) => put({ slot: e.target.value ? { d: today, m: toM(e.target.value) } : undefined, notBefore: undefined }, e.target.value ? '그 시각에 말 걸게요' : undefined)} /></label>
      {t.due && <label className="check"><input type="checkbox" checked={!!t.hard} onChange={(e) => put({ hard: e.target.checked || undefined })} />넘기면 안 되는 마감</label>}
      <Btn look="text" onClick={() => put({ rep: {} })}>매일 하는 일로</Btn>
    </div>
  );
}
const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toM = (v: string) => +v.slice(0, 2) * 60 + +v.slice(3);

// ── 나중에 ───────────────────────────────────────────────
function LaterSheet({ id }: { id: string }) {
  const t = useTask(id);
  const { s, now } = useSnap();
  if (!t) return null;
  const move = (to: Parameters<typeof A.later>[3], say: string) => {
    go((q, n) => [...A.later(q, t, n, to), ...(s.live.focus?.id === t.id ? [A.dropFocus(q)] : [])], say);
    closeSheet();
  };
  const fits = (d: number) => !t.hard || !t.due || add(now, d * 1440) < t.due;
  if (t.at) {
    const past = t.at < now;
    return (
      <Sheet title={past ? '못 갔어도 괜찮아요' : '못 갈 것 같아요?'}>
        <div className="stack">
          <button type="button" className="pick" onClick={() => swapSheet({ k: 'draft', kind: past ? 'late' : 'move', about: `${when(t.at!, now)} ${t.title}`, id })}>{past ? '연락할 말 대신 써줘요' : '미루자는 말 대신 써줘요'}</button>
          <button type="button" className="pick" onClick={() => swapSheet({ k: 'task', id })}>날짜를 바꿀게요</button>
          <button type="button" className="pick" onClick={() => (go((q, n) => A.letGo(q, t, n), '비워뒀어요'), closeSheet())}>취소됐어요</button>
        </div>
      </Sheet>
    );
  }
  const often = t.moved >= 3;
  return (
    <Sheet title="언제 다시 꺼낼까요?">
      {often && (
        <div className="tip">
          <p>{t.moved}번 옮겼네요. 마음이 약한 게 아니라 크기가 안 맞는 걸 수 있어요.</p>
          <div className="row"><Btn onClick={() => (act(A.edit(t, { size: 'tiny' }), `앞으로는 ‘${t.tiny.t}’로 꺼낼게요`), closeSheet())}>2분짜리로 바꾸기</Btn><Btn onClick={() => swapSheet({ k: 'stuck', id })}>왜 막히는지 보기</Btn></div>
        </div>
      )}
      <div className="stack">
        <button type="button" className="pick" onClick={() => move('hour', '1시간 뒤에 다시 꺼낼게요')}>1시간 뒤</button>
        {diff(now, at(lifeDay(now, s.me), 1080)) > 30 ? <button type="button" className="pick" onClick={() => move('evening', '저녁에 꺼낼게요')}>저녁에</button> : null}
        {fits(1) && <button type="button" className="pick" onClick={() => move('tomorrow', '내일 꺼낼게요. 오늘 몫에서는 뺐어요')}>내일</button>}
        {fits(7) && !t.rep && <button type="button" className="pick" onClick={() => move('week', '다음 주에 꺼낼게요')}>다음 주</button>}
        {!t.rep && <button type="button" className="pick quietly" onClick={() => (go((q, n) => A.letGo(q, t, n), '내려놨어요. 안 하기로 정한 것도 정리예요'), closeSheet())}>안 하기로 할래요</button>}
      </div>
      {t.hard && t.due && !fits(7) && <p className="note">{when(t.due, now)}까지라 더 뒤로는 안 보여드려요.</p>}
    </Sheet>
  );
}

// ── 막혔어요 ─────────────────────────────────────────────
function StuckSheet({ id }: { id: string }) {
  const t = useTask(id);
  const { s, now } = useSnap();
  const [why, setWhy] = useState<Why | null>(null);
  const [feel, setFeel] = useState('');
  const [th, setTh] = useState('');
  const [busy, setBusy] = useState(false);
  const [stray, setStray] = useState('');
  if (!t) return null;
  const pick = (w: Why) => {
    setWhy(w);
    act(A.stuck(s, t, now, w));
  };
  const small = shrink(t, 2);
  const tiny = () => closeAll(() => begin(t, 'tiny'));
  const focusing = s.live.focus?.id === t.id;
  const recut = async () => {
    setBusy(true);
    const b = await cut(t.title, { note: t.note, why: WHY.find((w) => w.k === why)?.t, done: t.steps.filter((x) => x.done).map((x) => x.t) }, s, now);
    const c = get().s.tasks.find((x) => x.id === id);
    if (c) act(A.edit(c, { steps: [...c.steps.filter((x) => x.done), ...toSteps(b.steps)], tiny: b.tiny }));
    setBusy(false);
  };
  const back = <Btn look="text" onClick={() => setWhy(null)}>다른 이유예요</Btn>;
  return (
    <Sheet title={why ? WHY.find((w) => w.k === why)!.t : '어떻게 막혔어요?'}>
      {!why && (
        <div className="stack">
          {WHY.map((w) => <button type="button" key={w.k} className="pick two" onClick={() => pick(w.k)}><b>{w.t}</b><span>{w.sub}</span></button>)}
        </div>
      )}
      {why === 'big' && (
        <>
          <p className="lead">전부 말고 이것만요.</p>
          <p className="big-move">{t.tiny.t}</p>
          <div className="row"><Btn look="main" onClick={tiny}>{t.tiny.min}분만 시작</Btn><Btn disabled={busy} onClick={() => void recut()}>{busy ? '자르는 중' : '더 잘게 잘라줘'}</Btn></div>
          <p className="note">이것도 크면, {small.t}. 그것만 해도 돼요.</p>
          {back}
        </>
      )}
      {why === 'where' && (
        <>
          <p className="lead">순서는 중요하지 않아요. 제일 만만한 걸 고르면 그게 첫 번째예요.</p>
          <div className="stack">
            {t.steps.filter((x) => !x.done).slice(0, 5).map((x) => (
              <button type="button" className="pick two" key={x.id} onClick={() => { const rest = t.steps.filter((y) => y.id !== x.id); const k = rest.filter((y) => y.done).length; act(A.edit(t, { steps: [...rest.slice(0, k), x, ...rest.slice(k)] })); closeAll(() => void (!focusing && begin(t, 'base'))); }}><b>{x.t}</b><span>{x.min}분</span></button>
            ))}
          </div>
          <Btn look="text" disabled={busy} onClick={() => void recut()}>{busy ? '쪼개는 중' : '다 어려워요, 다시 쪼개줘'}</Btn>
          {back}
        </>
      )}
      {why === 'fear' && (
        <>
          <p className="lead">지금 마음에 제일 가까운 건요?</p>
          <Chips label="감정" xs={FEELINGS} on={[feel]} pick={setFeel} />
          {feel && <p className="say" role="status">{FEELINGS.find((x) => x.k === feel)!.say}</p>}
          {feel && (
            <>
              <h3>혹시 이런 생각이 지나갔나요?</h3>
              <div className="stack">
                {THOUGHTS.map((x) => <button type="button" className="pick two" aria-pressed={th === x.t} key={x.t} onClick={() => setTh(x.t)}><b>“{x.t}”</b>{th === x.t && <span role="status">{x.back}</span>}</button>)}
              </div>
              <div className="row"><Btn look="main" onClick={tiny}>{t.tiny.min}분만 해보기</Btn><Btn look="text" onClick={() => swapSheet({ k: 'later', id })}>오늘은 말고</Btn></div>
            </>
          )}
          {back}
        </>
      )}
      {why === 'tired' && (
        <>
          <p className="lead">기운이 없는 건 게으른 게 아니에요. 오늘 하루를 기운에 맞춰요.</p>
          <div className="stack">
            <button type="button" className="pick" onClick={() => { go((q, n) => [...(focusing ? [A.dropFocus(q)] : []), A.rest(q, n, 10)]); setX({ restUntil: add(nowOf(), 10), done: undefined }); closeAll(() => void (location.hash = '#now')); }}>10분 쉬고 올게요</button>
            <button type="button" className="pick" onClick={tiny}>이것만 하기: {t.tiny.t}</button>
            <button type="button" className="pick" onClick={() => swapSheet({ k: 'later', id })}>다른 때로 옮기기</button>
            <button type="button" className="pick" onClick={() => { if (focusing) act(A.dropFocus(s)); pickSky('fog'); closeAll(() => void (location.hash = '#now')); }}>오늘은 안개로 바꾸기. 하나만 보여줘요</button>
          </div>
          {back}
        </>
      )}
      {why === 'perfect' && (
        <>
          <p className="lead">첫 판은 일부러 엉망으로 만들어요. 고치는 건 만드는 것보다 쉬워요.</p>
          <ul className="plain"><li>60점이면 통과예요</li><li>지우지 않고 앞으로만 가요</li><li>10분 뒤엔 무조건 멈춰요</li></ul>
          <div className="row"><Btn look="main" onClick={() => closeAll(() => { go((q, n) => A.start(q, t, 'base', 10, n)); location.hash = '#focus'; })}>엉망인 첫 판 10분</Btn>{back}</div>
        </>
      )}
      {why === 'away' && (
        <>
          <p className="lead">돌아왔네요. 샌 건 흔한 일이고, 알아차린 게 진짜 어려운 부분이에요.</p>
          <p className="big-move">{t.mark?.t ?? nextMove(t, 'base').t}</p>
          <form className="add" onSubmit={(e) => { e.preventDefault(); if (stray.trim()) act(A.newMemo(stray.trim(), now), '맡아뒀어요. 이제 잊어도 돼요'); setStray(''); }}>
            <input className="field" value={stray} onChange={(e) => setStray(e.target.value)} placeholder="샜던 생각, 여기 내려놓기" aria-label="샜던 생각" />
            <Btn type="submit" disabled={!stray.trim()}>맡기기</Btn>
          </form>
          <div className="row"><Btn look="main" onClick={() => { closeAll(() => void (!focusing && begin(t, 'base'))); }}>이어서 하기</Btn>{back}</div>
        </>
      )}
    </Sheet>
  );
}

// ── 찾은 것 ──────────────────────────────────────────────
function FindSheet({ id }: { id: string }) {
  const { s, now } = useSnap();
  const f = s.finds.find((x) => x.id === id);
  if (!f) return null;
  return (
    <Sheet title={f.title} foot={f.state === 'new' ? <><Btn look="main" onClick={() => (act(A.accept(f, nowOf()), '할 일로 나눠서 챙길게요'), closeSheet())}>챙겨줘</Btn><Btn onClick={() => (act([A.touch(f, { state: 'dropped' }), ...(f.key ? [A.setMe(s, { civicSeen: [...s.me.civicSeen, f.key] })] : [])], '다시 안 물어볼게요'), closeSheet())}>괜찮아요</Btn></> : undefined}>
      <p className="lead">{f.why}</p>
      <dl className="facts">
        {f.start && f.start > now && <div><dt>시작</dt><dd>{when(f.start, now)}</dd></div>}
        <div><dt>마감</dt><dd>{f.due ? when(f.due, now) : f.key ? '없어요. 아무 때나 한 번이면 돼요' : '확인이 필요해요'}{f.guess && <small>예년 일정으로 짐작한 날짜예요. 공고가 나면 바뀔 수 있어요.</small>}</dd></div>
        <div><dt>찾은 곳</dt><dd>{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.from}<Icon n="out" size={16} /></a> : f.from}{f.quote && <q>{f.quote}</q>}</dd></div>
      </dl>
      {f.steps.length > 0 && <><h3>이렇게 나눠둘게요</h3><ol className="plain num">{f.steps.map((x, i) => <li key={i}>{x.t} <small>{x.min}분</small></li>)}</ol></>}
      {f.docs.length > 0 && <><h3>챙길 것</h3><ul className="plain">{f.docs.map((d) => <li key={d}>{d}</li>)}</ul></>}
    </Sheet>
  );
}

// ── 대신 써주기 ──────────────────────────────────────────
function DraftSheet({ kind: k0, about: a0 = '', id }: { kind?: string; about?: string; id?: string }) {
  const { s, now } = useSnap();
  const [kind, setKind] = useState(k0 ?? '');
  const [about, setAbout] = useState(a0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [easy, setEasy] = useState(false);
  const d = DRAFTS.find((x) => x.k === kind);
  const write = async () => {
    setBusy(true);
    setText((await writeFor(kind, about, s, now, easy)).text);
    setBusy(false);
  };
  return (
    <Sheet title="대신 써드릴게요" foot={text ? <><Btn look="main" onClick={async () => { toast((await copy(text)) ? '복사했어요. 붙여넣기만 하면 돼요' : '길게 눌러 복사해 주세요'); if (id) { const t = s.tasks.find((x) => x.id === id); if (t) act(A.edit(t, { draft: text })); } }}>복사하기</Btn>{'share' in navigator && <Btn onClick={() => void navigator.share({ text }).catch(() => {})}>보내기 창 열기</Btn>}</> : <Btn look="main" disabled={!kind || busy} onClick={() => void write()}>{busy ? '쓰는 중' : '써주세요'}</Btn>}>
      <Chips label="종류" xs={DRAFTS} on={[kind]} pick={(k) => (setKind(k), setText(''))} />
      {d && <label className="lab">{d.ask}<textarea className="field" rows={2} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="짧게만 적어도 돼요" /></label>}
      {d && kind !== 'call' && <div className="lab-chips"><Chips label="말투" xs={[{ k: 'polite', t: '정중하게' }, { k: 'easy', t: '편한 사이' }]} on={[easy ? 'easy' : 'polite']} pick={(k) => (setEasy(k === 'easy'), setText(''))} /></div>}
      {text && <label className="lab">이대로 보내거나 고쳐 쓰세요<textarea className="field tall" rows={9} value={text} onChange={(e) => setText(e.target.value)} /></label>}
      {!text && <p className="note">보내는 건 언제나 직접 해요. 하루가 대신 보내는 일은 없어요.</p>}
    </Sheet>
  );
}

// ── 도움 ─────────────────────────────────────────────────
function HelpSheet() {
  const tel = (n: string, t: string, sub: string) => <a className="tel" href={`tel:${n.replace(/-/g, '')}`}><Icon n="phone" /><span><b>{n}</b>{t}<small>{sub}</small></span></a>;
  return (
    <Sheet title="지금은 할 일보다 당신이 먼저예요">
      <p className="lead">많이 힘든 순간을 지나고 있는 것 같아요. 혼자 버티지 않아도 돼요. 아래는 전부 사람이 받아요.</p>
      {tel('109', '자살예방 상담전화', '24시간, 비밀 보장')}
      {tel('1577-0199', '정신건강 위기상담', '24시간, 가까운 정신건강복지센터로 연결')}
      {tel('1388', '청소년 상담', '24시간, 만 9~24세')}
      {tel('119', '지금 위험하다면', '다쳤거나 약을 먹었다면 바로')}
      <p className="note">전화가 어려우면 지금 옆에 있거나 떠오르는 사람 한 명에게 “지금 좀 힘들어, 같이 있어줘”라고만 보내도 돼요.</p>
      <Btn onClick={async () => toast((await copy('지금 좀 힘들어. 잠깐 같이 있어줄 수 있어?')) ? '복사했어요' : '복사하지 못했어요. 그대로 적어 보내도 돼요')}>그 말 복사하기</Btn>
      <p className="note">적은 내용은 저장하거나 보내지 않았어요. 할 일과 알림은 오늘 잠시 쉬어도 돼요.</p>
      <Btn look="text" onClick={() => { pickSky('fog'); closeSheet(); }}>오늘은 하나만 보여줘요</Btn>
    </Sheet>
  );
}

// ── 지켜볼 곳 ────────────────────────────────────────────
function WatchSheet() {
  const [url, setUrl] = useState('');
  const [p, setP] = useState<Probe | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  const look = async () => {
    setBusy(true);
    setErr('');
    try {
      if (get().link === 'none') await join();
      const u = url.trim();
      setP(await api<Probe>('/api/me/probe', { url: /^\w+:/.test(u) ? u : 'https://' + u }, 'POST', 30_000));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '이 주소를 열지 못했어요.');
    }
    setBusy(false);
  };
  const ok = p && (p.type === 'ics' || p.count > 0);
  return (
    <Sheet title="어디를 지켜볼까요?" foot={ok ? <Btn look="main" onClick={() => { addWatch(p, words.split(/[,\s]+/).filter(Boolean)); closeSheet(); toast('지금 한 번 확인하고, 앞으로 4시간마다 볼게요'); }}>대신 지켜봐줘</Btn> : <Btn look="main" disabled={busy || !url.trim() || !hasServer()} onClick={() => void look()}>{busy ? '열어보는 중' : '확인하기'}</Btn>}>
      {!hasServer() && <p className="tip">지켜보기는 서버에 설치한 하루에서만 돌아가요. 지금은 기기에서만 쓰는 중이에요.</p>}
      <label className="lab">게시판이나 캘린더 주소<input className="field" type="url" inputMode="url" value={url} onChange={(e) => (setUrl(e.target.value), setP(null))} onKeyDown={(e) => e.key === 'Enter' && void look()} placeholder="https://" autoCapitalize="off" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      {p && (
        <>
          <p className="lead"><b>{p.name}</b> {p.type === 'ics' ? '캘린더를 찾았어요.' : p.count ? `글 ${p.count}개를 찾았어요.` : '글 목록이 없는 페이지예요. 공지사항 목록이 보이는 주소를 주세요.'}</p>
          {p.sample.length > 0 && <ul className="plain small">{p.sample.map((x) => <li key={x}>{x}</li>)}</ul>}
          {p.type === 'page' && p.count > 0 && <label className="lab">특히 챙길 낱말 (없어도 돼요)<input className="field" value={words} onChange={(e) => setWords(e.target.value)} placeholder="장학금, 기숙사" /></label>}
        </>
      )}
      {!p && <ul className="plain small"><li>학교·학과 공지사항, 구청·복지관 새 소식, 회사 게시판</li><li>구글·애플·아웃룩 캘린더의 구독 주소(.ics)</li><li>로그인해야 보이는 곳은 볼 수 없어요</li></ul>}
    </Sheet>
  );
}

// ── 알림 ─────────────────────────────────────────────────
export function PushBody({ then }: { then?: () => void }) {
  const { push } = useSnap();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const turn = async () => {
    setBusy(true);
    try {
      if (await enablePush()) {
        if (get().push === 'on') await testPush();
        then?.();
      }
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : '알림을 켜지 못했어요. 브라우저 설정을 확인해 주세요.');
    }
    setBusy(false);
  };
  if (__DEMO__) return <p className="note">알림은 설치한 앱에서 와요. 체험판에서는 화면을 열어둔 동안 이 안에서 말을 걸어요.</p>;
  if (push === 'install')
    return (
      <div className="tip">
        <p>아이폰과 아이패드는 홈 화면에 넣은 앱만 알림을 받을 수 있어요.</p>
        <ol className="plain num"><li>아래쪽 공유 버튼 누르기</li><li>‘홈 화면에 추가’ 고르기</li><li>홈 화면의 하루를 열고 알림 켜기</li></ol>
      </div>
    );
  if (push === 'denied') return <p className="tip">이 사이트의 알림이 꺼져 있어요. 브라우저 주소창 옆 설정에서 알림을 ‘허용’으로 바꾸면 돼요.</p>;
  if (push === 'on') return <div className="row"><p className="lead">알림이 켜져 있어요.</p><Btn onClick={async () => { const r = await testPush().catch(() => ({ n: 0 })); toast(r.n ? '보냈어요. 곧 도착해요' : '지금은 보내지 못했어요'); }}>한 번 보내보기</Btn><Btn look="text" onClick={() => void disablePush()}>이 기기는 끄기</Btn></div>;
  return (
    <>
      {push === 'no' && !('Notification' in window) ? <p className="note">이 브라우저에서는 앱이 열려 있는 동안만 화면 안에서 챙길 수 있어요.</p> : <Btn look="main" disabled={busy} onClick={() => void turn()}>{busy ? '켜는 중' : '알림 켜기'}</Btn>}
      {push === 'no' && <p className="note">{isIos ? '' : '지금은 앱이 열려 있을 때만 챙겨요. 서버에 설치하면 닫혀 있어도 챙길 수 있어요.'}</p>}
      {msg && <p className="err" role="alert">{msg}</p>}
    </>
  );
}
function PreviewSheet() {
  const { s, sent, now, push } = useSnap();
  const ns = useMemo(() => preview(s, sent, now), [s, sent, now]);
  return (
    <Sheet title="오늘 이렇게 말 걸게요">
      <p className="lead">대답이 없으면 더 크게 울리지 않고, 같은 일을 더 작게 물어봐요. 세 번까지만요.</p>
      {ns.length ? <ul className="talks">{ns.map((n) => <li key={n.key}><time>{hhmm(n.at)}</time><div><b>{n.title}</b><p>{n.body}</p><p className="acts">{n.acts.map((a) => <span key={a.a}>{a.t}</span>)}</p></div></li>)}</ul> : <p className="note">{s.me.nudges ? '오늘은 더 말 걸 일이 없어요.' : '알림을 쉬는 중이에요.'}</p>}
      {push !== 'on' && <PushBody />}
    </Sheet>
  );
}

// ── 기기 연결 ────────────────────────────────────────────
function PairSheet() {
  const [code, setCode] = useState('');
  const [v, set] = useState('');
  const [err, setErr] = useState('');
  const run = (f: () => Promise<void>) => f().catch((e) => setErr(e instanceof ApiError ? e.message : '다시 해주세요.'));
  return (
    <Sheet title="다른 기기에서도 쓰기">
      <h3>이 기기의 하루를 다른 기기로</h3>
      {code ? <p className="code" aria-live="polite">{code.slice(0, 4)} {code.slice(4)}<small>10분 동안, 한 번만 쓸 수 있어요</small></p> : <Btn onClick={() => void run(async () => { if (get().link === 'none') await join(); setCode((await api<{ code: string }>('/api/me/pair', {})).code); })}>연결 번호 만들기</Btn>}
      <h3>다른 기기의 하루를 여기로</h3>
      <form className="add" onSubmit={(e) => { e.preventDefault(); void run(async () => { await pairWith(v); toast('연결했어요'); closeSheet(); }); }}>
        <input className="field" inputMode="numeric" autoComplete="one-time-code" value={v} onChange={(e) => set(e.target.value)} placeholder="여덟 자리 번호" aria-label="연결 번호" />
        <Btn type="submit" disabled={v.replace(/\D/g, '').length !== 8}>연결</Btn>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
    </Sheet>
  );
}

const view = (s: SheetKey) => {
  switch (s.k) {
    case 'capture': return <CaptureSheet text={s.text} mic={s.mic} />;
    case 'task': return <TaskSheet id={s.id} />;
    case 'later': return <LaterSheet id={s.id} />;
    case 'stuck': return <StuckSheet id={s.id} />;
    case 'find': return <FindSheet id={s.id} />;
    case 'draft': return <DraftSheet kind={s.kind} about={s.about} id={s.id} />;
    case 'help': return <HelpSheet />;
    case 'watch': return <WatchSheet />;
    case 'push': return <Sheet title="놓치지 않게 말 걸어드릴게요"><p className="lead">약속, 약, 진짜 마감은 꼭. 나머지는 하루에 {get().s.me.budget}번 안에서만요.</p><PushBody then={() => closeSheet()} /></Sheet>;
    case 'preview': return <PreviewSheet />;
    case 'pair': return <PairSheet />;
    case 'pause': return <PauseSheet />;
    case 'clinic': return <ClinicSheet />;
    case 'day': return <DaySheet date={s.date} />;
    case 'sky': return <Sheet title="지금 마음 날씨는요?"><p className="lead">바꾸면 오늘 담을 양도 바로 달라져요.</p><SkyPicker onPick={() => closeSheet()} /></Sheet>;
  }
};
export const Sheets = () => <>{useSheets().map((x) => <div key={x.n}>{view(x.s)}</div>)}</>;

