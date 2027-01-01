import { useState } from 'react';
import * as A from '../../shared/act.ts';
import { uid } from '../../shared/breakdown.ts';
import { GRADE, WHYS } from '../../shared/why.ts';
import type { Profile } from '../../shared/types.ts';
import { act, forget, fresh, hasServer, hello, join, sync, toast, travel, useSnap } from '../store.ts';
import { mind } from '../brain.ts';
import { Btn, canSave, Chips, copy, Icon, openSheet, saveFile, Toggle } from '../ui.tsx';
import { PushBody } from './sheets.tsx';
import { flip, HARDS, Hours, ROLES } from './Welcome.tsx';

export function SettingsPage() {
  const { s, link, feed, push } = useSnap();
  const me = s.me;
  const put = (p: Partial<Profile>) => act(A.setMe(s, p));
  const [med, setMed] = useState('');
  const [time, setTime] = useState('09:00');
  const [sure, setSure] = useState(false);
  const save = () => saveFile('haru.json', new Blob([JSON.stringify({ haru: 1, at: new Date().toISOString(), data: A.entities(s) }, null, 1)], { type: 'application/json' }));
  const load = async (f?: File) => {
    try {
      const j = JSON.parse(await f!.text()) as { haru: number; data: ReturnType<typeof A.entities> };
      if (j.haru !== 1 || !Array.isArray(j.data)) throw new Error();
      act(j.data.filter((e) => e && typeof e.id === 'string' && typeof e.u === 'number' && ['task', 'day', 'watch', 'find', 'park', 'memo', 'me'].includes(e.k)).map((e) => A.touch(e, {})));
      toast('가져왔어요');
    } catch {
      toast('하루에서 내보낸 파일이 아니에요');
    }
  };
  return (
    <div className="page">
      <header className="page-h"><a className="btn icon" href="#now" aria-label="돌아가기"><Icon n="left" /></a><h1>설정</h1></header>
      {__DEMO__ && <Trial />}

      <section>
        <h2>말 걸기</h2>
        <Toggle on={me.nudges} set={(v) => put({ nudges: v })} sub="끄면 모든 알림을 쉬어요">먼저 말 걸기</Toggle>
        {me.nudges && (
          <>
            {push === 'on' ? <div className="in"><PushBody /></div> : <div className="in"><PushBody /></div>}
            <Hours />
            <label className="range">하루에 많아야 <b>{me.budget}번</b><input type="range" min={1} max={10} value={me.budget} onChange={(e) => put({ budget: +e.target.value })} /><small>약속, 약, 진짜 마감은 이 수에 넣지 않아요</small></label>
            <Chips label="말투" xs={[{ k: 'warm', t: '다정하게' }, { k: 'short', t: '짧게' }]} on={[me.tone]} pick={(k) => put({ tone: k })} />
            <Btn className="full" onClick={() => openSheet({ k: 'preview' })}><Icon n="bell" size={20} />오늘 언제 말 걸지 미리 보기</Btn>
          </>
        )}
      </section>

      <section>
        <h2>몸 챙기기</h2>
        <Toggle on={me.care.meal} set={(v) => put({ care: { ...me.care, meal: v } })}>점심 먹었는지 묻기</Toggle>
        <Toggle on={me.care.water} set={(v) => put({ care: { ...me.care, water: v } })}>오후에 물 한 컵</Toggle>
        <Toggle on={me.care.move} set={(v) => put({ care: { ...me.care, move: v } })}>자리에서 한 번 일어나기</Toggle>
        <Toggle on={me.care.wash} set={(v) => put({ care: { ...me.care, wash: v } })}>밤에 세수만이라도</Toggle>
        <h3>약</h3>
        {me.meds.length > 0 && <ul className="rows">{me.meds.map((m) => <li key={m.id}><Icon n="pill" /><span className="grow"><b>{m.name}</b><small>매일 {m.time}</small></span><Btn look="icon" aria-label={`${m.name} 빼기`} onClick={() => act(A.setMe(s, { meds: me.meds.filter((x) => x.id !== m.id) }), '뺐어요')}><Icon n="x" size={18} /></Btn></li>)}</ul>}
        <form className="add" onSubmit={(e) => { e.preventDefault(); if (!med.trim()) return; put({ meds: [...me.meds, { id: uid('md'), name: med.trim().slice(0, 30), time }] }); setMed(''); }}>
          <input className="field" value={med} onChange={(e) => setMed(e.target.value)} placeholder="아침 약" aria-label="약 이름" /><input className="field time" type="time" value={time} onChange={(e) => setTime(e.target.value || '09:00')} aria-label="먹는 시각" /><Btn type="submit" disabled={!med.trim()}>넣기</Btn>
        </form>
        <p className="note">먹었다고 답할 때까지 세 번 물어봐요. 헷갈릴 땐 더 먹지 말고 확인부터 하라고 알려줘요.</p>
      </section>

      <section>
        <h2>나에 대해</h2>
        <label className="lab">부를 이름<input className="field" value={me.name} onChange={(e) => put({ name: e.target.value.slice(0, 20) })} placeholder="안 써도 돼요" /></label>
        <h3>생활</h3>
        <Chips label="생활" xs={ROLES} on={me.roles} pick={(k) => put({ roles: flip(me.roles, k) })} />
        <h3>쉬워지면 좋을 것</h3>
        <Chips label="쉬워지면 좋을 것" xs={HARDS} on={me.hard} pick={(k) => put({ hard: flip(me.hard, k) })} />
        <label className="lab">태어난 해 (국가건강검진 대상인 해를 챙겨요)<input className="field short" inputMode="numeric" value={me.birthYear ?? ''} onChange={(e) => { const v = +e.target.value.replace(/\D/g, '').slice(0, 4); put({ birthYear: v || undefined }); }} placeholder="1995" /></label>
      </section>

      <section>
        <h2>화면과 소리</h2>
        <Chips label="화면" xs={[{ k: 'auto', t: '하루의 빛을 따라' }, { k: 'light', t: '밝게' }, { k: 'dark', t: '어둡게' }]} on={[me.theme]} pick={(k) => put({ theme: k })} />
        <Toggle on={me.sound} set={(v) => put({ sound: v })}>해가 질 때 종소리</Toggle>
      </section>

      <section>
        <h2>기기와 기록</h2>
        <p className="note">
          {__DEMO__ ? '' : link === 'on' ? '이 기기와 내 하루 서버에 저장돼요. 기기를 연결하면 같은 하루를 볼 수 있어요.' : link === 'lost' ? '서버가 이 기기를 알아보지 못해요. 기록은 기기에 그대로 있어요.' : link === 'off' ? '서버와 잠시 끊겼어요. 적은 것은 기기에 있고, 연결되면 저장돼요.' : '기록은 이 기기에만 있어요.'}
          {mind() ? ' 쪼개기와 알아보기에는 AI를 쓰고 있어요.' : ' 지금은 AI 없이 내장된 방법으로 도와드려요.'}
        </p>
        {hasServer() && (link === 'none' || link === 'lost') && <Btn className="full" onClick={() => void hello().then(() => join()).then(sync).then(() => toast('연결했어요'), () => toast('연결하지 못했어요'))}>서버에 연결하기</Btn>}
        {hasServer() && <Btn className="full" onClick={() => openSheet({ k: 'pair' })}><Icon n="link" size={20} />다른 기기에서도 쓰기</Btn>}
        {feed && link !== 'lost' && <Btn className="full" onClick={async () => toast((await copy(`${location.origin}/cal/${feed}.ics`)) ? '캘린더 앱의 ‘구독 추가’에 붙여넣으면 돼요' : '복사하지 못했어요')}><Icon n="cal" size={20} />내 캘린더 앱에서 보기</Btn>}
        <div className="row">{canSave() && <Btn onClick={() => void save()}>내보내기</Btn>}<label className="btn soft">가져오기<input type="file" accept="application/json" hidden onChange={(e) => void load(e.target.files?.[0])} /></label></div>
        {sure ? (
          <div className="tip"><p>{__DEMO__ ? '' : '기기와 서버의 '}모든 기록이 바로 지워지고 되돌릴 수 없어요.</p><div className="row"><Btn look="main" onClick={() => void forget().catch(() => toast('서버에서 지우지 못했어요. 연결을 확인해 주세요'))}>모두 지우기</Btn><Btn onClick={() => setSure(false)}>그만두기</Btn></div></div>
        ) : <Btn look="text" onClick={() => setSure(true)}>모든 기록 지우기</Btn>}
      </section>

      <section>
        <h2>더 보기</h2>
        <a className="btn soft full" href="#why">왜 이렇게 만들었나요?</a>
        <Btn className="full" onClick={() => openSheet({ k: 'help' })}><Icon n="phone" size={20} />지금 힘들다면</Btn>
      </section>
    </div>
  );
}

/** 체험판에서만: 꾸며낸 한 달에서는 시간을 옮겨보고, 내 하루에서는 어디에 저장되는지 알려준다 */
function Trial() {
  const { now: t, sample, cloud } = useSnap();
  const [at, set] = useState('0');
  const go = (k: string) => {
    set(k);
    const real = new Date();
    const m = +k - (real.getHours() * 60 + real.getMinutes());
    // 밤을 넘기지 않도록 앞으로만 간다
    travel(k === '0' ? 0 : m < 0 ? m + 1440 : m);
  };
  return (
    <section>
      <h2>체험판</h2>
      {sample ? (
        <>
          <p className="note">지금 보는 건 꾸며낸 한 달이에요. 시간을 옮기면 아침부터 밤까지 미리 볼 수 있어요. 지금은 {t.slice(11)}이에요.</p>
          <Chips label="시간 옮겨보기" xs={[{ k: '0', t: '지금' }, { k: '490', t: '아침' }, { k: '800', t: '한낮' }, { k: '1100', t: '해질녘' }, { k: '1385', t: '밤' }]} on={[at]} pick={go} />
          <div className="row"><Btn look="main" onClick={() => void fresh()}>내 하루 시작하기</Btn><claude-share /></div>
        </>
      ) : (
        <>
          <p className="note">{cloud ? '적은 것은 Claude 계정의 내 공간에 저장돼서, 다른 기기에서 열어도 이어져요. 나만 볼 수 있어요.' : '적은 것은 이 브라우저에만 남아요.'} 꺼져 있을 때 오는 알림과 게시판 지켜보기는 설치한 앱에서 움직여요.</p>
          <div className="row"><claude-share /></div>
        </>
      )}
    </section>
  );
}

export function WhyPage() {
  return (
    <div className="page why-p">
      <header className="page-h"><a className="btn icon" href="#setup" aria-label="돌아가기"><Icon n="left" /></a><h1>왜 이렇게 만들었나요?</h1></header>
      <p className="lead">시작하기, 시간 가늠하기, 기억하기가 유난히 어려운 사람들이 있어요. ADHD와 우울을 겪는 사람들의 말과 연구에서 출발했고, 그렇게 만든 방법은 누구에게나 쓸모가 있었어요.</p>
      <p className="note">하루는 의료기기가 아니고 진단이나 치료를 대신하지 않아요. 근거가 약한 것은 약하다고 적었어요.</p>
      {WHYS.map((w) => (
        <section key={w.key}>
          <p className="hurt">“{w.hurt}”</p>
          <h2>{w.how}</h2>
          <p>{w.what}</p>
          <p className={`grade ${w.grade}`}>{GRADE[w.grade]}</p>
          {w.but && <p className="note">{w.but}</p>}
          <ul className="refs">{w.refs.map((r) => <li key={r.doi}><a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer">{r.t}</a></li>)}</ul>
        </section>
      ))}
    </div>
  );
}

