import { useState } from 'react';
import * as A from '../../shared/act.ts';
import { civicFor } from '../../shared/civic.ts';
import { clock, dayOf, diff, span, when } from '../../shared/time.ts';
import { makeTask } from '../../shared/capture.ts';
import type { LT, Watch } from '../../shared/types.ts';
import { act, api, ApiError, get, go, hasServer, now as nowOf, sync, toast, useSnap } from '../store.ts';
import { mind, research, type Answer } from '../brain.ts';
import { Btn, Icon, More, openSheet } from '../ui.tsx';
import { AnswerBody, FindRow } from './Capture.tsx';
import { civicFinding } from '../../shared/civic.ts';

export function CarePage() {
  const { s, now } = useSnap();
  const news = s.finds.filter((f) => !f.del && f.state === 'new').sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const watches = s.watches.filter((w) => !w.del);
  const parks = s.parks.filter((p) => !p.del && p.state === 'wait');
  const memos = s.memos.filter((m) => !m.del).sort((a, b) => b.at.localeCompare(a.at));
  const [q, setQ] = useState('');
  const have = new Set(s.finds.filter((f) => !f.del).map((f) => f.key));
  const ahead = civicFor(s.me, now, 240).filter((h) => !have.has(h.key) && !s.me.civicSeen.includes(h.key));
  const hit = memos.filter((m) => !q.trim() || m.text.replace(/\s/g, '').includes(q.replace(/\s/g, '')));
  return (
    <div className="page">
      <header className="page-h"><h1>대신 챙기고 있어요</h1></header>

      {news.length > 0 && (
        <section>
          <h2>이거, 챙길까요? <small>{news.length}</small></h2>
          <div className="finds">{news.slice(0, 6).map((f) => <FindRow key={f.id} f={f} />)}</div>
          {news.length > 6 && <More label={`${news.length - 6}개 더`}><div className="finds">{news.slice(6).map((f) => <FindRow key={f.id} f={f} />)}</div></More>}
        </section>
      )}

      <Ask />

      <section>
        <h2>지켜보는 곳</h2>
        {watches.length ? <ul className="rows">{watches.map((w) => <WatchRow key={w.id} w={w} now={now} />)}</ul> : <p className="note">학교 공지, 구청 소식, 캘린더 주소를 맡기면 매일 들어가 보지 않아도 돼요. 신청 기간이 보이면 여기에 올려둘게요.</p>}
        <Btn className="full" onClick={() => openSheet({ k: 'watch' })}><Icon n="eye" size={20} />지켜볼 곳 맡기기</Btn>
      </section>

      <section>
        <h2>대신 써주기</h2>
        <p className="note">늦은 답장, 미루자는 말, 거절, 전화 대본. 첫 문장이 제일 어려우니까요.</p>
        <Btn className="full" onClick={() => openSheet({ k: 'draft' })}><Icon n="pen" size={20} />뭐라고 말하지?</Btn>
      </section>

      {parks.length > 0 && (
        <section><h2>하루만 맡아둔 마음</h2><ul className="rows">{parks.map((p) => { const ok = p.until <= now; return (
          <li key={p.id} className="wrap"><span className="grow"><b>{p.text}</b><small>{ok ? '하루가 지났어요. 아직 원해요?' : `${span(diff(now, p.until))} 뒤에 다시 물어볼게요`}</small></span>
            <Btn onClick={() => act(A.touch(p, { state: 'no' }), '내려놨어요')}>이제 괜찮아요</Btn>{ok && <Btn onClick={() => act([A.touch(p, { state: 'yes' }), makeTask({ type: 'task', title: p.text }, nowOf())], '할 일로 옮겼어요')}>아직 원해요</Btn>}</li>
        ); })}</ul></section>
      )}

      {ahead.length > 0 && (
        <section>
          <h2>올해 다가오는 것</h2>
          <p className="note">{s.me.roles.length ? '고른 생활에 맞춰 뽑았어요. 때가 되면 먼저 말할게요.' : '설정에서 어떤 생활을 하는지 고르면 더 챙길 수 있어요.'}</p>
          <ul className="rows ahead">{ahead.slice(0, 8).map((h) => (
            <li key={h.key}><time>{+h.end.slice(5, 7)}월<small>{h.guess ? '예년 기준' : `${+h.end.slice(8, 10)}일까지`}</small></time><span className="grow"><b>{h.title}</b><small>{h.item.from.replace(' (예년 기준)', '')}</small></span><Btn look="text" onClick={() => { const f = { ...civicFinding(h, nowOf()), id: 'c:' + h.key, u: Date.now() }; act(A.accept(f, nowOf()), '열리는 날부터 꺼내드릴게요'); }}>미리 챙겨줘</Btn></li>
          ))}</ul>
        </section>
      )}

      <section>
        <h2>기억해둔 것</h2>
        {memos.length > 4 && <label className="find-in"><Icon n="search" size={18} /><input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="여권 어디 뒀더라" aria-label="기억해둔 것 찾기" /></label>}
        {hit.length ? <ul className="rows memos">{hit.slice(0, 30).map((m) => <li key={m.id}><span className="grow"><Linked t={m.text} /><small>{when(m.at, now, false)}</small></span><Btn look="icon" aria-label="지우기" onClick={() => act(A.remove(m), '지웠어요')}><Icon n="x" size={18} /></Btn></li>)}</ul> : <p className="note">{q ? '그런 건 못 찾았어요.' : '“여권은 책상 두 번째 서랍”처럼 맡기면 물어볼 때 찾아드려요.'}</p>}
      </section>
    </div>
  );
}
const Linked = ({ t }: { t: string }) => (
  <p className="memo">{t.split(/(https?:\/\/\S+)/).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noreferrer">{x}</a> : x))}</p>
);

function Ask() {
  const { s } = useSnap();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<Answer | null>(null);
  const [err, setErr] = useState('');
  const run = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setErr('');
    setA(null);
    try {
      const r = await research(q.trim(), s, nowOf());
      setA(r);
      const have = new Set(get().s.finds.filter((f) => f.state !== 'dropped').map((f) => f.id));
      act(r.finds.filter((f) => !have.has(f.id)));
      if (r.by === 'ai' && r.text) go((_, n) => A.newMemo(`${q.trim()}\n${r.text}`, n));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '지금은 찾아보지 못했어요.');
    }
    setBusy(false);
  };
  return (
    <section>
      <h2>알아봐 드릴까요?</h2>
      <form className="add" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="청년월세 지원 신청 언제까지야?" aria-label="알아볼 것" />
        <Btn type="submit" disabled={busy || !q.trim()}>{busy ? '찾는 중' : '알아봐줘'}</Btn>
      </form>
      {busy && <p className="wait" role="status">{mind() ? '공식 사이트부터 찾아보고 있어요. 1분쯤 걸려요' : '찾아보고 있어요'}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      {a && <div className="answer"><AnswerBody a={a} /></div>}
      {!mind() && !a && <p className="note">지금은 세금, 장학금, 검진처럼 해마다 돌아오는 일정을 알려드릴 수 있어요. AI를 연결하면 웹에서도 찾아와요.</p>}
    </section>
  );
}

function WatchRow({ w, now }: { w: Watch; now: LT }) {
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    try {
      const r = await api<{ found: number }>('/api/me/look', { id: w.id }, 'POST', 120_000);
      await sync();
      toast(r.found ? `${r.found}개를 찾았어요` : '새로 챙길 건 없어요');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : '확인하지 못했어요');
    }
    setBusy(false);
  };
  return (
    <li className="wrap">
      <span className="grow"><b><a href={w.url} target="_blank" rel="noreferrer">{w.name}</a></b><small className={w.ok === false ? 'bad' : ''}>{w.ok === false ? w.err : w.checked ? `${dayOf(w.checked) === dayOf(now) ? '' : when(w.checked, now, false) + ' '}${clock(w.checked)}에 확인${w.type === 'ics' ? ` · 일정 ${w.events?.length ?? 0}개` : ''}` : hasServer() ? '첫 확인을 기다리는 중' : '서버에 연결되면 볼게요'}</small></span>
      <Btn look="icon" aria-label={`${w.name} 지금 확인`} disabled={busy || !hasServer()} onClick={() => void look()}><Icon n="redo" size={20} /></Btn>
      <Btn look="icon" aria-label={`${w.name} 그만 보기`} onClick={() => act(A.remove(w), '그만 볼게요')}><Icon n="x" size={20} /></Btn>
    </li>
  );
}
