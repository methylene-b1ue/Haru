import { useEffect, useRef, useState } from 'react';
import type { Finding, Task } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { known, toSteps } from '../../shared/breakdown.ts';
import { isCrisis, makeTask, needsTravel, type Item } from '../../shared/capture.ts';
import { add, clock, when } from '../../shared/time.ts';
import { act, api, ApiError, get, hasServer, join, now, setX, sync, toast, useSnap } from '../store.ts';
import { canDictate, cut, deep, dictate, mind, quick, research, shrinkImage, type Answer, type Img } from '../brain.ts';
import { draft } from '../persist.ts';
import { Btn, closeSheet, Icon, openSheet, Sheet, swapSheet } from '../ui.tsx';
import { pickSky, dueSay } from './Now.tsx';

type Out =
  | { n: number; k: 'task'; id: string }
  | { n: number; k: 'memo'; id: string; text: string }
  | { n: number; k: 'park'; id: string; text: string }
  | { n: number; k: 'feel'; text: string }
  | { n: number; k: 'ask'; q: string; a?: Answer; err?: string }
  | { n: number; k: 'link'; url: string; text: string; p?: Probe; err?: string };
export interface Probe {
  url: string;
  name: string;
  type: 'page' | 'ics';
  count: number;
  sample: string[];
}
let n = 0;

export function CaptureSheet({ text: init = '', mic }: { text?: string; mic?: boolean }) {
  const { s } = useSnap();
  const [text, put] = useState(() => init || draft());
  const set = (t: string) => (put(t), void draft(t));
  const [imgs, setImgs] = useState<Img[]>([]);
  const [outs, setOuts] = useState<Out[]>([]);
  const [busy, setBusy] = useState('');
  const [rec, setRec] = useState<(() => void) | null>(null);
  const [note, setNote] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const patch = (k: number, p: Partial<Out>) => setOuts((xs) => xs.map((x) => (x.n === k ? ({ ...x, ...p } as Out) : x)));
  const listen = () => {
    if (rec) return rec();
    const before = text ? text + '\n' : '';
    setNote('');
    const stop = dictate((t) => set(before + t), (err) => {
      setRec(null);
      if (err === 'not-allowed') setNote('마이크를 쓸 수 없게 되어 있어요. 브라우저 설정에서 켤 수 있어요.');
      else if (err && err !== 'no-speech' && err !== 'aborted') setNote('지금은 받아쓰기가 안 돼요. 적어서 맡겨도 똑같이 알아들어요.');
    });
    setRec(() => stop);
  };
  useEffect(() => {
    if (mic && canDictate()) listen();
    else box.current?.focus();
    return () => rec?.();
    // 처음 한 번만
  }, []);

  const ask = async (k: number, q: string) => {
    try {
      const a = await research(q, get().s, now());
      patch(k, { a });
      if (a.by === 'ai' && a.text) act(A.newMemo(`${q}\n${a.text}`, now()));
      const have = new Set(get().s.finds.filter((f) => f.state !== 'dropped').map((f) => f.id));
      act(a.finds.filter((f) => !have.has(f.id)));
    } catch (e) {
      patch(k, { err: e instanceof ApiError ? e.message : '지금은 찾아보지 못했어요. 조금 뒤 다시 해볼게요.' });
    }
  };
  const probe = async (k: number, url: string) => {
    if (!hasServer()) return patch(k, { err: '지켜보기는 설치한 앱에서 할 수 있어요. 주소는 기억해둘게요.' });
    try {
      if (get().link === 'none') await join();
      patch(k, { p: await api<Probe>('/api/me/probe', { url }, 'POST', 30_000) });
    } catch (e) {
      patch(k, { err: e instanceof ApiError ? e.message : '이 주소를 열지 못했어요.' });
    }
  };
  const take = (xs: Item[]) => {
    const t = now();
    const news: Out[] = [];
    for (const x of xs) {
      const k = ++n;
      if (x.type === 'task') {
        const y = makeTask(x, t);
        act(y);
        news.push({ n: k, k: 'task', id: y.id });
        // 처음 보는 일은 뒤에서 더 잘 쪼갠다
        if (!x.ai && !known(y.title) && mind())
          void cut(y.title, {}, get().s, t).then((b) => {
            const c = get().s.tasks.find((z) => z.id === y.id);
            if (c && !c.del && c.status === 'open' && !c.steps.some((z) => z.done)) act(A.edit(c, { steps: toSteps(b.steps), tiny: b.tiny, cat: b.cat, energy: b.energy, docs: c.docs ?? (b.docs?.length ? b.docs : undefined), ...(x.min || c.at ? {} : { min: b.min }) }));
          });
      } else if (x.type === 'memo') {
        const m = A.newMemo(x.text, t);
        act(m);
        news.push({ n: k, k: 'memo', id: m.id, text: x.text });
      } else if (x.type === 'park') {
        const p = A.newPark(x.text, t);
        act(p);
        news.push({ n: k, k: 'park', id: p.id, text: x.text });
      } else if (x.type === 'ask') {
        news.push({ n: k, k: 'ask', q: x.text });
        void ask(k, x.text);
      } else if (x.type === 'link') {
        news.push({ n: k, k: 'link', url: x.url, text: x.text });
        void probe(k, x.url);
      } else news.push({ n: k, k: 'feel', text: x.text });
    }
    setOuts((o) => [...news, ...o]);
  };
  const send = async () => {
    rec?.();
    const t = text.trim();
    if (!t && !imgs.length) return;
    if (isCrisis(t)) {
      draft('');
      return swapSheet({ k: 'help' });
    }
    const long = imgs.length > 0 || t.length > 90 || t.split('\n').filter((l) => l.trim()).length >= 5;
    setNote('');
    if (mind() && long) {
      setBusy(imgs.length ? '사진을 읽고 있어요' : '하나씩 나누고 있어요');
      try {
        take(await deep(t, imgs, get().s, now()));
      } catch (e) {
        if (imgs.length) {
          setBusy('');
          return setNote(e instanceof ApiError ? e.message : '사진을 읽지 못했어요.');
        }
        take(quick(t, now()));
      }
      setBusy('');
    } else if (imgs.length) return setNote('사진 읽기는 AI가 연결되어 있어야 해요. 내용을 적어주시면 바로 맡을게요.');
    else take(quick(t, now()));
    set('');
    setImgs([]);
  };
  const any = outs.length > 0;
  return (
    <Sheet title={any ? '맡았어요' : '맡기기'}>
      {any && (
        <ul className="outs" aria-live="polite">
          {outs.map((o) => <li key={o.n}><OutCard o={o} again={() => { if (o.k === 'ask') { patch(o.n, { err: undefined }); void ask(o.n, o.q); } }} drop={() => setOuts((xs) => xs.filter((x) => x.n !== o.n))} /></li>)}
        </ul>
      )}
      <div className={`catch ${any ? 'again' : ''}`}>
        <textarea ref={box} value={text} onChange={(e) => set(e.target.value)} rows={any ? 2 : 5} placeholder={any ? '더 있으면 이어서' : rec ? '듣고 있어요' : '아무거나, 생각나는 순서대로 적어주세요.\n순서도 날짜 형식도 상관없어요.'} aria-label="맡길 내용" onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && void send()} />
        {imgs.length > 0 && <div className="imgs">{imgs.map((i, k) => <button type="button" key={k} aria-label={`사진 ${k + 1} 빼기`} onClick={() => setImgs(imgs.filter((_, j) => j !== k))}><img alt="" src={`data:${i.type};base64,${i.data}`} /></button>)}</div>}
        <div className="catch-b">
          {canDictate() && <Btn look="icon" aria-pressed={!!rec} aria-label={rec ? '받아쓰기 끝내기' : '말로 맡기기'} onClick={listen}><Icon n="mic" /></Btn>}
          {mind()?.images && <Btn look="icon" aria-label="사진으로 맡기기" onClick={() => file.current?.click()}><Icon n="cam" /></Btn>}
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={async (e) => { const fs = [...(e.target.files ?? [])].slice(0, 3); e.target.value = ''; try { setImgs(await Promise.all(fs.map(shrinkImage))); } catch { setNote('이 사진은 열 수 없어요.'); } }} />
          <Btn look="main" disabled={!!busy || (!text.trim() && !imgs.length)} onClick={() => void send()}>{busy || (any ? '이것도 맡기기' : '맡기기')}</Btn>
        </div>
        {note && <p className="err" role="alert">{note}</p>}
      </div>
      {!any && (
        <div className="hints">
          <p>이런 것도 알아들어요</p>
          <ul>
            <li>“내일 3시 치과, 목요일까지 보고서”</li>
            <li>“매주 월요일 분리수거”</li>
            <li>“30만원짜리 헤드폰 사고 싶다” <span>하루 맡아뒀다가 다시 물어볼게요</span></li>
            <li>학교 공지 게시판 주소 <span>{hasServer() ? '새 글을 대신 확인할게요' : '설치한 앱에서 대신 확인해요'}</span></li>
          </ul>
        </div>
      )}
      {any && s.live.focus && <Btn look="soft" className="full" onClick={() => closeSheet()}>하던 일로 돌아가기</Btn>}
    </Sheet>
  );
}

function OutCard({ o, again, drop }: { o: Out; again: () => void; drop: () => void }) {
  const { s, now: t } = useSnap();
  if (o.k === 'task') {
    const x = s.tasks.find((y) => y.id === o.id);
    if (!x || x.del) return null;
    return (
      <div className="out">
        <h3>{x.title}</h3>
        <p>{x.rep ? repSay(x) : dueSay(x, t) || '날짜가 없어서, 기운에 맞는 날 꺼낼게요'}{x.hard && x.due ? ' · 꼭 지킬 마감으로 볼게요' : ''}</p>
        {!x.at && <p className="sub">첫 동작은 {x.tiny.t}</p>}
        {x.at && needsTravel(x.title) && <Travel t={x} />}
        <div className="row"><Btn look="text" onClick={() => openSheet({ k: 'task', id: x.id })}>고치기</Btn><Btn look="text" onClick={() => (act(A.remove(x)), drop())}>빼기</Btn></div>
      </div>
    );
  }
  if (o.k === 'memo') return <div className="out"><h3>{o.text}</h3><p>기억해뒀어요. 챙김에서 찾을 수 있어요.</p></div>;
  if (o.k === 'park') return <div className="out"><h3>{o.text}</h3><p>하루만 맡아둘게요. 내일 이맘때 아직 원하는지 물어볼게요.</p></div>;
  if (o.k === 'feel' && /배고/.test(o.text))
    return (
      <div className="out">
        <h3>먹는 게 먼저예요</h3>
        <p>바나나 하나, 편의점 김밥 한 줄도 한 끼예요. 고르기 어려우면 어제 먹은 걸로 해요.</p>
        <div className="row"><Btn onClick={() => (act(A.care(s, t, '끼니 챙기기', 'meal')), toast('잘했어요. 오늘 그림에 남겼어요'), closeSheet())}>먹었어요</Btn></div>
      </div>
    );
  if (o.k === 'feel' && /졸리|졸려|피곤|아프|아파/.test(o.text))
    return (
      <div className="out">
        <h3>{/아프|아파/.test(o.text) ? '몸이 먼저예요' : '쉬는 것도 오늘 일이에요'}</h3>
        <p>오늘 담을 양을 줄이고 잠깐 눈을 감아도 괜찮아요.</p>
        <div className="row"><Btn onClick={() => (act(A.rest(s, t)), setX({ restUntil: add(t, 20) }), closeSheet())}>20분 쉴래요</Btn><Btn look="text" onClick={() => (pickSky('rain'), closeSheet())}>오늘은 비로 할게요</Btn></div>
      </div>
    );
  if (o.k === 'feel')
    return (
      <div className="out">
        <h3>그랬군요</h3>
        <p>이유를 찾지 않아도 돼요. 오늘 담을 양부터 줄일까요?</p>
        <div className="row"><Btn onClick={() => (pickSky('rain'), closeSheet())}>오늘은 비로 할게요</Btn><Btn look="text" onClick={() => openSheet({ k: 'help' })}>사람과 얘기하고 싶어요</Btn></div>
      </div>
    );
  if (o.k === 'ask')
    return (
      <div className="out">
        <h3>{o.q}</h3>
        {!o.a && !o.err && <p className="wait">{mind() ? '공식 사이트부터 찾아보고 있어요. 닫아도 챙김에 정리해둘게요' : '찾아보고 있어요'}</p>}
        {o.err && <><p className="err">{o.err}</p><Btn look="text" onClick={again}>다시 찾아보기</Btn></>}
        {o.a && <AnswerBody a={o.a} />}
      </div>
    );
  return <LinkCard o={o} drop={drop} />;
}
export function AnswerBody({ a }: { a: Answer }) {
  return (
    <>
      <p>{a.text}</p>
      {a.finds.map((f) => <FindRow key={f.id} f={f} />)}
      {a.links.length > 0 && <ul className="links">{a.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.title}<Icon n="out" size={16} /></a></li>)}</ul>}
      {a.by === 'ai' && a.finds.length > 0 && <p className="sub">AI가 웹에서 찾은 내용이에요. 날짜는 출처에서 한 번 확인해 주세요.</p>}
    </>
  );
}
export function FindRow({ f }: { f: Finding }) {
  const { s, now: t } = useSnap();
  const live = s.finds.find((x) => x.id === f.id) ?? f;
  const host = f.url ? new URL(f.url).hostname.replace(/^www\./, '') : '';
  return (
    <div className="find">
      <button type="button" className="find-t" onClick={() => openSheet({ k: 'find', id: f.id })}>
        <b>{f.title}</b>
        <span>{f.due ? `${when(f.due, t)}까지` : f.start && f.start > t ? `${when(f.start, t, false)}부터` : f.key ? '아무 때나 한 번이면 돼요' : '날짜는 확인이 필요해요'}{f.guess ? ' · 예년 기준' : ''}{host ? ` · ${host}` : ''}</span>
      </button>
      {live.state === 'new' ? <Btn onClick={() => act(A.accept(live, now()), '할 일로 나눠서 챙길게요')}>챙겨줘</Btn> : <span className="kept">{live.state === 'kept' ? '챙기는 중' : '넘김'}</span>}
    </div>
  );
}
function LinkCard({ o, drop }: { o: Extract<Out, { k: 'link' }>; drop: () => void }) {
  const { s } = useSnap();
  const host = new URL(o.url).hostname.replace(/^www\./, '');
  const on = o.p && s.watches.find((w) => !w.del && w.url === o.p!.url);
  const keep = () => (act(A.newMemo([o.text, o.url].filter(Boolean).join('\n'), now()), '주소를 기억해뒀어요'), drop());
  return (
    <div className="out">
      <h3>{o.p?.name ?? host}</h3>
      {!o.p && !o.err && <p className="wait">어떤 곳인지 열어보고 있어요</p>}
      {o.err && <><p className="err">{o.err}</p><Btn onClick={keep}>주소 기억해두기</Btn></>}
      {o.p && !on && (
        <>
          <p>{o.p.type === 'ics' ? '캘린더네요. 일정을 가져와서 하루에 함께 보여줄까요?' : o.p.count ? `글 ${o.p.count}개가 보여요. 새 글이 올라오면 신청 기간만 골라서 알려줄까요?` : '글 목록은 없는 페이지예요.'}</p>
          {o.p.sample.length > 0 && <ul className="plain small">{o.p.sample.map((x) => <li key={x}>{x}</li>)}</ul>}
          <div className="row">
            {(o.p.type === 'ics' || o.p.count > 0) && <Btn look="main" onClick={() => addWatch(o.p!, [])}>대신 지켜봐줘</Btn>}
            <Btn look="text" onClick={keep}>주소만 기억해줘</Btn>
          </div>
        </>
      )}
      {on && <p>{on.checked ? (on.type === 'ics' ? `일정 ${on.events?.length ?? 0}개를 가져왔어요.` : '지켜보고 있어요. 찾은 건 챙김에 올려둘게요.') : '첫 확인을 하고 있어요'}</p>}
    </div>
  );
}
export function addWatch(p: Probe, words: string[]): void {
  const w = A.newWatch(p.url, p.name, p.type, words);
  act(w);
  // 저장이 서버에 닿은 다음 바로 한 번 본다
  void sync()
    .then(() => api('/api/me/look', { id: w.id }, 'POST', 120_000))
    .catch(() => {})
    .then(sync);
}
function Travel({ t }: { t: Task }) {
  return (
    <div className="travel">
      <p>{t.travel === undefined ? '가는 데 얼마나 걸려요?' : t.travel ? `${clock(add(t.at!, -t.travel))}에 나가라고 알려줄게요` : '나갈 준비 알림은 안 할게요'}</p>
      <div className="chips" role="group" aria-label="이동 시간">
        {[0, 10, 20, 40, 60, 90].map((m) => <button type="button" key={m} className="chip" aria-pressed={t.travel === m} onClick={() => act(A.edit(t, { travel: m }))}>{m ? `${m}분` : '안 나가요'}</button>)}
      </div>
    </div>
  );
}
export const repSay = (t: Task): string => {
  const d = t.rep?.days;
  const day = t.rep?.dom ? `매월 ${t.rep.dom}일` : !d?.length || d.length === 7 ? '매일' : d.length === 5 && !d.includes(0) && !d.includes(6) ? '평일마다' : d.length === 2 && d.includes(0) && d.includes(6) ? '주말마다' : `${t.rep?.every === 2 ? '격주' : t.rep?.every ? `${t.rep.every}주마다` : '매주'} ${d.map((x) => '일월화수목금토'[x]).join('·')}${d.length === 1 ? '요일' : ''}`;
  return day + (t.slot ? ` ${clock(`2000-01-01T${String(Math.floor(t.slot.m / 60)).padStart(2, '0')}:${String(t.slot.m % 60).padStart(2, '0')}`)}` : '');
};

