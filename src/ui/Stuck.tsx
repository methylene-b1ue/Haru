import { useMemo, useState } from 'react'
import { ALREADY } from '../engine/library'
import { AREAS, type State, type Thing } from '../engine/types'
import { foldText, minutes } from '../engine/fold'
import { suggest } from '../engine/suggest'
import { addKind, addPiece, begin, peekToday } from '../engine/store'
import { clock } from '../engine/time'
import { isRisk } from '../engine/risk'
import { past } from '../engine/korean'
import { Icon, Page, Scene, copy, dyeVars, type Nav } from './bits'
import { sfx } from './sound'
import type { Sewn } from './Home'

/** 막힌 이유마다 다른 문을 연다. 의지가 부족하다는 항목은 없다. */
export function Stuck({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const now = Date.now()
  const a = s.active
  const doors: [string, string, () => void][] = [
    ['몸이 안 움직여요', '발가락부터 하나씩', () => nav.go({ v: 'wakeflow' })],
    ['뭐부터 할지 모르겠어요', '세 가닥 중에 하나 뽑기', () => nav.go({ v: 'pull' })],
    ['너무 커 보여요', '손에 들어올 때까지 접기', () => nav.go({ v: 'big' })],
    ['하기 무섭거나 창피해요', '첫 문장을 대신 써 둘게요', () => nav.go({ v: 'avoid' })],
    ['자꾸 딴 데로 새요', '옆에 누가 있는 것처럼 같이', () => { const g = a ? null : suggest(s, now)[0]; if (g) begin(now, g.thing, g.level, 'together'); nav.reset() }],
    ['지루해서 못 하겠어요', '노래 한 곡 안에 끝내기', () => nav.go({ v: 'song' })],
    ['자책이 멈추지 않아요', '그 말을 한 번 다시 읽기', () => nav.go({ v: 'court' })],
  ]
  return (
    <Page title="어디서 막혔어요?" lead="막히는 데는 이유가 있어요. 가까운 걸 고르면 돼요." dye="podo" night={night} onBack={nav.back}>
      <ul className="doors">{doors.map(([t, d, f]) => <li key={t}><button onClick={() => { sfx.tap(); f() }}><b>{t}</b><span>{d}</span></button></li>)}</ul>
      <button className="crisis-link" onClick={() => nav.go({ v: 'crisis' })}><b>죽고 싶은 생각이 들어요</b><span>지금 바로 이야기할 수 있는 곳이 있어요</span></button>
    </Page>
  )
}

/** 뽑기. 고르는 힘이 없을 때는 운에 맡겨도 된다. 세 가닥 모두 지금 할 만한 작은 일이다. */
export function Pull({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const [round, setRound] = useState(0)
  const three = useMemo(() => {
    const xs = suggest(s, Date.now()).slice(0, 9)
    const pick = [xs[(round * 3) % xs.length], xs[(round * 3 + 1) % xs.length], xs[(round * 3 + 2) % xs.length]]
    return pick.sort(() => Math.random() - 0.5)
  }, [round])
  const [got, setGot] = useState<number | null>(null)
  const g = got === null ? null : three[got]
  const lv = g ? Math.min(g.thing.steps.length - 1, Math.max(g.level, g.thing.steps.length - 2)) : 0
  return (
    <Scene dye="jjok" night={night} onClose={nav.reset} closeLabel="닫기"
      foot={g ? <><button className="btn" onClick={() => { begin(Date.now(), g.thing, lv); nav.reset() }}>이걸로 할게요</button><button className="text center" onClick={() => { setGot(null); setRound(round + 1) }}>다시 뽑기</button></> : undefined}>
      {g ? <><p className="meta">{AREAS[g.thing.area].name} · {minutes(g.thing.steps[lv].m)}</p><h1 className="big in">{g.thing.steps[lv].t}</h1></> : <>
        <h1 className="big">한 가닥만 당겨 보세요</h1><p className="lead">뭐가 나와도 금방 끝나는 크기예요.</p>
        <div className="threads">{three.map((x, i) => <button key={x.thing.id} style={dyeVars((['gam', 'chija', 'honghwa'] as const)[i], night)} aria-label={`${i + 1}번째 실 당기기`} onClick={() => { sfx.fold(); setGot(i) }}><i /><b /></button>)}</div></>}
    </Scene>
  )
}

/** 큰일을 접어 보인다. 어느 크기를 골라도 된다. */
export function Big({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const now = Date.now()
  const g = s.active ? { thing: s.active.thing } : null
  const [t, setT] = useState('')
  const [thing, setThing] = useState<Thing | null>(g?.thing ?? null)
  const items = s.items.filter((i) => !i.done && !i.drawer).slice(-5).reverse()
  const make = (text: string, item?: string): Thing => ({ id: item ? 'i:' + item : 'x-' + text.slice(0, 20), name: text, ...foldText(text), from: 'bed', gap: 24, weight: 1, item })
  const cut = () => { if (isRisk(t)) { nav.go({ v: 'crisis' }); return } sfx.fold(); setThing(make(t.trim())) }
  if (thing) {
    const n = thing.steps.length
    return (
      <Page title="접어 봤어요" lead="손이 가는 크기를 고르세요. 제일 작은 것도 하나로 쳐요." dye={AREAS[thing.area].dye} night={night} onBack={() => (g ? nav.back() : setThing(null))}>
        <div className="ladder">{thing.steps.map((x, i) => (
          <button key={x.t} style={{ width: `${100 - (i * 34) / Math.max(1, n - 1)}%`, ...dyeVars(AREAS[thing.area].dye, night) }} onClick={() => { sfx.tap(); begin(now, thing, i); nav.reset() }}><b>{x.t}</b><span>{minutes(x.m)}</span></button>
        ))}</div>
      </Page>
    )
  }
  return (
    <Page title="뭐가 커 보여요?" dye="jjok" night={night} onBack={nav.back}
      foot={<button className="btn" disabled={!t.trim()} onClick={cut}><Icon n="fold" s={20} />접어 볼게요</button>}>
      <label className="sr" htmlFor="big-t">커 보이는 일</label>
      <input id="big-t" value={t} onChange={(e) => setT(e.target.value)} placeholder="예: 보고서 쓰기" autoFocus maxLength={60} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && t.trim() && cut()} />
      {items.length > 0 && <><h2>바구니에서</h2><div className="chips">{items.map((i) => <button key={i.id} onClick={() => setThing({ ...make(i.text, i.id), steps: i.steps, area: i.area })}>{i.text}</button>)}</div></>}
    </Page>
  )
}

const SCRIPTS: { id: string; name: string; note: string; msgs: string[]; step?: string }[] = [
  { id: 'reply', name: '답장이 너무 늦었어요', note: '긴 설명이 없어도 돼요. 받는 사람은 대개 반가워해요.', msgs: ['답이 많이 늦었지! 보고 나서 답한 줄 알았어. 잘 지냈어?', '늦게 답해서 미안해. 요즘 정신이 좀 없었어. 지금이라도 말하고 싶어서.', '답이 늦어 죄송합니다. 확인했고, 내용은 ( )까지 정리해서 보내겠습니다.'] },
  { id: 'late', name: '늦을 것 같아요', note: '짧게, 도착 시각만 알려 주면 돼요.', msgs: ['미안, 나 20분 늦을 것 같아. 도착하면 바로 연락할게!', '죄송합니다. 20분 정도 늦을 것 같습니다. 먼저 시작해 주세요.'] },
  { id: 'cancel', name: '약속을 못 지키겠어요', note: '미루는 것도 약속을 챙기는 방법이에요.', msgs: ['오늘 몸이 안 좋아서 못 갈 것 같아. 정말 미안해. 다음 주에 다시 잡아도 될까?', '갑자기 죄송합니다. 오늘 참석이 어려울 것 같습니다. 다른 날로 옮길 수 있을까요?'] },
  { id: 'clinic', name: '병원에 전화하기', note: '그대로 읽어도 돼요. 상대는 하루에도 수십 번 듣는 말이에요.', msgs: ['안녕하세요, 진료 예약하려고 전화드렸어요. 처음이고요, 이번 주나 다음 주 오후에 가능한 시간이 있을까요?', '안녕하세요, 예약했던 ○○○인데요. 날짜를 옮기고 싶어요. 가능한 날이 언제인가요?', '안녕하세요, 지난번 예약에 못 갔어요. 다시 잡을 수 있을까요?'] },
  { id: 'money', name: '밀린 돈, 고지서', note: '연락하면 나눠 내거나 미룰 방법을 알려 주는 곳이 많아요.', msgs: ['안녕하세요, 납부가 늦어져서 연락드렸어요. 지금 내야 할 금액이 얼마이고, 나눠 낼 수 있는지 궁금합니다.', '안녕하세요, 연체된 금액을 확인하고 싶어요. 납부 방법을 문자로 받을 수 있을까요?'] },
  { id: 'work', name: '마감을 넘겼어요', note: '언제까지 줄 수 있는지가 이유보다 중요해요.', msgs: ['약속드린 날짜를 넘겨 죄송합니다. 현재 ( )까지 되어 있고, ( )요일 오전까지 마무리해서 드리겠습니다.', '혼자 정리하기 어려운 부분이 있어 늦어졌습니다. 10분만 같이 봐 주실 수 있을까요?'] },
  { id: 'help', name: '도와 달라고 말하기', note: '무엇을 해 주면 되는지 하나만 적으면 상대가 편해요.', msgs: ['나 요즘 좀 힘들어. 해결해 달라는 건 아니고, 그냥 알고 있어 줬으면 해서.', '나 지금 미루던 일 하나 하려는데, 30분만 통화 켜 놓고 옆에 있어 줄래? 말은 안 해도 돼.', '혹시 이번 주에 우리 집에 한 번 와 줄 수 있어? 혼자 치우기가 좀 어려워서.'] },
]
/** 피하고 싶은 일. 첫 문장을 대신 써 준다. */
export function Avoid({ night, nav, id }: { night: boolean; nav: Nav; id?: string }) {
  const [k, setK] = useState(id ?? null)
  const [ok, setOk] = useState<number | null>(null)
  const [edit, setEdit] = useState<Record<number, string>>({})
  const x = SCRIPTS.find((q) => q.id === k)
  if (!x) return (
    <Page title="어떤 일이 걸려 있어요?" lead="미룰수록 커 보이지만, 대부분은 한 문장이면 풀리기 시작해요." dye="honghwa" night={night} onBack={nav.back}>
      <ul className="doors">{SCRIPTS.map((q) => <li key={q.id}><button onClick={() => setK(q.id)}><b>{q.name}</b></button></li>)}</ul>
    </Page>
  )
  return (
    <Page title={x.name} lead={x.note} dye="honghwa" night={night} onBack={() => (id ? nav.back() : (setK(null), setEdit({}), setOk(null)))}
      foot={ok !== null ? <button className="btn" onClick={() => { const t: Thing = { id: 'x-avoid', name: x.name, area: /clinic|money/.test(x.id) ? 'admin' : 'people', steps: [{ t: '붙여 넣고 보내기', m: 1 }, { t: '그 대화창 열기', m: 0.3 }], from: 'bed', gap: 24, weight: 1 }; begin(Date.now(), t, 0); nav.reset() }}>지금 보낼게요</button> : undefined}>
      {x.msgs.map((m, i) => (
        <div className="script" key={i}>
          <label className="sr" htmlFor={'sc' + i}>{i + 1}번째 문장</label>
          <textarea id={'sc' + i} rows={3} value={edit[i] ?? m} onChange={(e) => setEdit({ ...edit, [i]: e.target.value })} />
          <button className="btn sm line" onClick={async () => { if (await copy(edit[i] ?? m)) { sfx.tap(); setOk(i) } }}>{ok === i ? '복사했어요' : '복사하기'}</button>
        </div>
      ))}
    </Page>
  )
}

/** 노래 한 곡 안에 끝내기 */
export function Song({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const g = s.active ? { thing: s.active.thing, level: s.active.level } : suggest(s, Date.now()).find((x) => ['home', 'admin', 'wash', 'work'].includes(x.thing.area)) ?? suggest(s, Date.now())[0]
  const go = (mode: 'plain' | 'together') => { const t = { ...g.thing, steps: g.thing.steps.map((x, i) => (i === g.level ? { ...x, m: 4 } : x)) }; begin(Date.now(), t, g.level, mode); nav.reset() }
  return (
    <Scene dye="gam" night={night} onClose={nav.back} closeLabel="닫기" foot={<><button className="btn" onClick={() => go('plain')}>노래 틀고 시작</button><button className="text center" onClick={() => go('together')}>노래 없이, 같이 하기</button></>}>
      <p className="meta">노래 한 곡, 4분</p><h1 className="big">{g.thing.steps[g.level].t}</h1>
      <p className="lead">좋아하는 노래를 틀고, 노래가 끝나면 같이 끝내요. 다 못 해도 노래는 끝나요. 자리를 옮겨서 해도 좋아요.</p>
    </Scene>
  )
}

const VOICES = ['오늘도 아무것도 못 했어', '나는 왜 이럴까', '남들은 다 하는데', '또 미뤘어', '나는 게을러', '이미 늦었어']
const FACTS: Record<string, string> = {
  '나는 왜 이럴까': '시작이 어려운 건 성격이 아니라 뇌가 일을 꺼내 쓰는 방식과 관련이 있어요. 성인 ADHD에서 반복해서 확인된 특징이에요.',
  '남들은 다 하는데': '보이는 건 남들이 한 결과이고, 내가 아는 건 내가 하는 과정이에요. 둘은 같은 자로 잴 수 없어요.',
  '또 미뤘어': '미루기는 하려던 걸 제때 떠올리는 힘과 이어져 있어요. 마음이 없어서가 아니에요.',
  '나는 게을러': '하고 싶은 마음이 있으니까 괴로운 거예요. 마음이 없는 것과 몸이 안 움직이는 건 다른 일이에요.',
  '이미 늦었어': '제일 이른 때는 지났을지 몰라요. 그다음으로 이른 때는 지금이에요.',
}
const REPLIES = ['오늘 많이 힘들었겠다. 그래도 여기까지 왔네.', '그 상황이면 누구라도 멈췄을 거야.', '오늘은 작은 거 하나면 돼. 나머지는 내일 보자.', '너는 네가 생각하는 것보다 애쓰고 있어.']
/** 자책을 한 번 다시 읽는다. 감정에 이름을 붙이라고 하지 않고, 사실을 보고 자리를 바꿔 말한다. */
export function Court({ s, night, nav, onSewn }: { s: State; night: boolean; nav: Nav; onSewn: (x: Sewn) => void }) {
  const [step, setStep] = useState(0)
  const [v, setV] = useState('')
  const [r, setR] = useState('')
  const now = Date.now()
  const day = peekToday(s, now)
  const facts = (day?.pieces ?? []).slice(-4)
  const week = Object.values(s.days).filter((d) => now - d.opened < 7 * 86400000).reduce((n, d) => n + d.pieces.length, 0)
  const mine = s.kind.filter((k) => k.reply).slice(-1)[0]
  const choose = (x: string) => { if (isRisk(x)) { nav.go({ v: 'crisis' }); return } setV(x); setStep(1) }
  if (step === 0) return (
    <Page title="지금 어떤 말이 들려요?" lead="머릿속에서 나를 나무라는 그 말이요." dye="podo" night={night} onBack={nav.back}
      foot={<button className="btn" disabled={!v.trim()} onClick={() => choose(v.trim())}>이 말이에요</button>}>
      <div className="chips big">{VOICES.map((x) => <button key={x} onClick={() => choose(x)}>{x}</button>)}</div>
      <label className="sr" htmlFor="voice">직접 적기</label><input id="voice" value={v} onChange={(e) => setV(e.target.value)} placeholder="직접 적어도 돼요" maxLength={80} />
    </Page>
  )
  if (step === 1) return (
    <Scene dye="podo" night={night} onClose={nav.reset} closeLabel="닫기" foot={<button className="btn" onClick={() => setStep(2)}>읽었어요</button>}>
      <p className="struck"><s>{v}</s></p>
      <h1>{facts.length ? '오늘 남은 장면은 이래요' : week ? '이번 주에 남은 장면은 이래요' : '이 말은 사실이 아니라 판결이에요'}</h1>
      {facts.length > 0 ? <ul className="scenes">{facts.map((p) => <li key={p.id}><time>{clock(p.at)}</time>{p.how === 'already' ? p.label : past(p.label)}</li>)}</ul>
        : week > 0 ? <p className="lead">{week}조각이요. 하나하나가 실제로 있었던 일이에요.</p> : null}
      <p className="lead">{FACTS[v] ?? '힘든 날의 기억은 한 덩어리로 뭉쳐서 보여요. 실제 하루는 그보다 잘게 나뉘어 있어요.'}</p>
      {mine && <blockquote>{mine.reply}<cite>지난번의 내가 적어 둔 말</cite></blockquote>}
    </Scene>
  )
  return (
    <Page title="친구가 똑같은 말을 한다면" lead={`“${v}” 하고요. 뭐라고 답해 줄 거예요?`} dye="podo" night={night} onBack={() => setStep(1)}
      foot={<button className="btn" disabled={!r.trim()} onClick={() => {
        if (isRisk(r)) { nav.go({ v: 'crisis' }); return }
        addKind(v, r.trim(), Date.now())
        nav.reset()
        onSewn({ id: addPiece(Date.now(), { thing: 'x-kind', area: 'mind', label: '나에게 다정하게 말하기', how: 'did' }), label: '나에게 다정하게 말하기', how: 'did' })
      }}>나에게도 이 말을 할게요</button>}>
      <div className="chips big">{REPLIES.map((x) => <button key={x} aria-pressed={r === x} onClick={() => setR(x)}>{x}</button>)}</div>
      <label className="sr" htmlFor="reply">직접 적기</label><textarea id="reply" rows={3} value={r} onChange={(e) => setR(e.target.value)} placeholder="내 말로 적으면, 다음에 힘들 때 다시 보여 줄게요" maxLength={200} />
    </Page>
  )
}

/** 이미 한 일 꿰매기. 여러 개를 이어서 누를 수 있다. */
export function Already({ s, night, nav, onSewn }: { s: State; night: boolean; nav: Nav; onSewn: (x: Sewn) => void }) {
  const [got, setGot] = useState<{ id: string; label: string }[]>([])
  const [t, setT] = useState('')
  const add = (label: string, thing: string, area: Thing['area']) => {
    sfx.fold()
    const id = addPiece(Date.now(), { thing, area, label, how: 'already' })
    setGot((g) => [...g, { id, label }])
  }
  const own = () => { const x = t.trim(); if (!x) return; if (isRisk(x)) { nav.go({ v: 'crisis' }); return } add(x, 'x-' + x.slice(0, 20), foldText(x).area); setT('') }
  const today = peekToday(s, Date.now())?.pieces ?? []
  const n = (l: string) => today.filter((p) => p.label === l).length
  return (
    <Page title="이미 한 게 있을 거예요" lead="작아서 세지 않았던 것들이요." dye="ok" night={night} onBack={nav.back}
      foot={<button className="btn" onClick={() => { nav.reset(); const l = got[got.length - 1]; if (l) onSewn({ ...l, how: 'already' }) }}>{got.length ? `${got.length}조각 꿰매기` : '돌아가기'}</button>}>
      <div className="chips big">{ALREADY.map((a) => <button key={a.label} className={n(a.label) ? 'on' : ''} onClick={() => add(a.label, a.thing, a.area)}>{a.label}{n(a.label) > 1 && <em>{n(a.label)}번</em>}</button>)}</div>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); own() }}><label className="sr" htmlFor="own">직접 적기</label><input id="own" value={t} onChange={(e) => setT(e.target.value)} placeholder="다른 것도 적어요" maxLength={40} /><button className="btn sm" disabled={!t.trim()}>넣기</button></form>
    </Page>
  )
}
