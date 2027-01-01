import { useRef, useState } from 'react'
import { AREAS, type Knot, type State } from '../engine/types'
import { begin, capture, doneKnot, editItem, removeItem, removeKnot, saveKnot, setSet, uid, type Caught } from '../engine/store'
import { itemThing, occurrence } from '../engine/suggest'
import { clock, dateLabel, dayKey, fromLocal, local, span } from '../engine/time'
import { toICS } from '../engine/ics'
import { isRisk, withoutRisk } from '../engine/risk'
import { DYES } from '../engine/dyes'
import { Icon, Page, saver, type Nav } from './bits'
import { host } from './host'
import { sfx } from './sound'
import { pushState, togglePush } from './push'

export const whenText = (c: Pick<Caught, 'at' | 'due' | 'daily'>): string => {
  if (c.daily && c.at) { const [h, m] = c.at.split(':').map(Number); return `매일 ${clock(new Date(2000, 0, 1, h, m))}` }
  if (c.at) return `${dateLabel(c.at.slice(0, 10))} ${clock(fromLocal(c.at))}`
  if (c.due) return `${dateLabel(c.due)}까지`
  return ''
}
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }
const Speech = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition

/** 적다가 다른 데로 가거나 앱이 닫혀도 쓰던 글은 남는다. */
const draft = {
  get: () => { try { return localStorage.getItem('haru-draft') ?? '' } catch { return '' } },
  set: (x: string) => { try { if (x) localStorage.setItem('haru-draft', x); else localStorage.removeItem('haru-draft') } catch { /* 남기지 못해도 쓰는 데는 지장이 없다 */ } },
}
/** 꺼내기. 분류도 날짜도 묻지 않는다. 아는 만큼 알아듣고 제자리에 둔다. */
export function Catch({ s, night, nav, text = '' }: { s: State; night: boolean; nav: Nav; text?: string }) {
  const [t, setT0] = useState(() => text || draft.get())
  const setT = (x: string) => { setT0(x); draft.set(x) }
  const [got, setGot] = useState<Caught[]>([])
  const [hear, setHear] = useState(false)
  const rec = useRef<Rec | null>(null)
  const put = () => {
    if (!t.trim()) return
    if (isRisk(t)) { capture(withoutRisk(t), Date.now()); setT(''); nav.go({ v: 'crisis' }); return }
    sfx.fold()
    setGot([...capture(t, Date.now()), ...got]); setT('')
  }
  const talk = () => {
    if (hear) { rec.current?.stop(); return }
    const r = new Speech!()
    const base = t ? t + '\n' : ''
    r.lang = 'ko-KR'; r.interimResults = true; r.continuous = true
    r.onresult = (e) => setT(base + Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript.trim()).join('\n'))
    r.onend = r.onerror = () => setHear(false)
    rec.current = r
    try { r.start(); setHear(true) } catch { setHear(false) }
  }
  const left = s.items.filter((i) => !i.done && !i.drawer).length
  return (
    <Page title="머릿속에 있는 것" lead="쏟아 놓기만 하면 돼요. 정리는 여기서 할게요." dye="podo" night={night} onBack={nav.back}
      foot={got.length > 0 && !t.trim() ? <button className="btn" onClick={nav.back}>다 꺼냈어요</button> : <button className="btn" onClick={put} disabled={!t.trim()}>꺼내 놓기</button>}>
      <label className="sr" htmlFor="dump">머릿속에 있는 것</label>
      <div className="pad"><textarea id="dump" rows={5} value={t} autoFocus onChange={(e) => setT(e.target.value)} placeholder={'내일 3시 치과\n금요일까지 세금\n엄마한테 답장'} />
        {Speech && host.speech && <button className={'mic' + (hear ? ' on' : '')} onClick={talk} aria-pressed={hear}><Icon n="mic" s={20} />{hear ? '듣고 있어요' : '말로 하기'}</button>}</div>
      {got.length > 0 && <ul className="rows" aria-live="polite">{got.map((c) => (
        <li key={c.id}><div><b>{c.text}</b><span>{c.kind === 'knot' ? `${whenText(c)}에 묶어 뒀어요` : c.due ? `${whenText(c)}, 때가 되면 꺼내 줄게요` : '바구니에 넣어 뒀어요'}</span></div>
          <button className="text" onClick={() => { if (c.kind === 'knot') nav.go({ v: 'knot', id: c.id }); else { removeItem(c.id); setGot(got.filter((x) => x.id !== c.id)) } }}>{c.kind === 'knot' ? '고치기' : '빼기'}</button></li>
      ))}</ul>}
      {got.length > 0 && <p className="note">이제 잊어도 돼요. 할 수 있을 때 하나씩 보여 줄게요.</p>}
      {left > 0 && <button className="text" onClick={() => nav.go({ v: 'basket' })}>바구니 보기</button>}
    </Page>
  )
}

/** 바구니. 밀린 순서도 빨간 글씨도 없다. */
export function Basket({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const now = Date.now()
  const live = s.items.filter((i) => !i.done && !i.drawer).sort((a, b) => (a.due ?? '9') < (b.due ?? '9') ? -1 : 1)
  const drawer = s.items.filter((i) => !i.done && i.drawer)
  const [open, setOpen] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  return (
    <Page title="바구니" lead={live.length ? '다 할 필요는 없어요. 때가 되면 하나씩 꺼내 드려요.' : '지금은 비어 있어요. 떠오르는 게 있으면 꺼내 놓으세요.'} dye="podo" night={night} onBack={nav.back}
      foot={<button className="btn" onClick={() => nav.go({ v: 'catch' })}>꺼내 놓기</button>}>
      <ul className="rows">{live.map((i) => (
        <li key={i.id} className={open === i.id ? 'open' : ''}>
          <button className="row-main" onClick={() => setOpen(open === i.id ? null : i.id)} aria-expanded={open === i.id}>
            <i className="dot" style={{ background: DYES[AREAS[i.area].dye].shades[1] }} /><div><b>{i.text}</b><span>{i.due ? whenText(i) : i.steps[i.steps.length - 1].t + '부터'}</span></div></button>
          {open === i.id && <div className="row-more">
            <button className="btn sm" onClick={() => { begin(now, itemThing(i), Math.min(2, i.steps.length - 1)); nav.reset() }}>지금 하기</button>
            <label>언제까지 <input type="date" id={'due-' + i.id} value={i.due ?? ''} onChange={(e) => editItem(i.id, { due: e.target.value || undefined })} /></label>
            <button className="text" onClick={() => editItem(i.id, { drawer: true })}>서랍에 넣기</button><button className="text" onClick={() => removeItem(i.id)}>지우기</button></div>}
        </li>))}</ul>
      {drawer.length > 0 && <section><button className="text" onClick={() => setShow(!show)} aria-expanded={show}>서랍 {show ? '닫기' : '열기'}</button>
        <p className="note">한동안 손이 안 간 일은 여기로 옮겨 둬요. 놓아줘도 괜찮은 일들이에요.</p>
        {show && <ul className="rows">{drawer.map((i) => <li key={i.id}><div><b>{i.text}</b></div><button className="text" onClick={() => editItem(i.id, { drawer: false })}>꺼내기</button><button className="text" onClick={() => removeItem(i.id)}>놓아주기</button></li>)}</ul>}</section>}
    </Page>
  )
}

/** 매듭: 때가 정해진 일. 약과 약속. */
export function Knots({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const now = Date.now(), key = dayKey(now, s.set.dayStart)
  const meds = s.knots.filter((k) => k.daily).sort((a, b) => (a.at < b.at ? -1 : 1))
  const appts = s.knots.filter((k) => !k.daily && occurrence(k, now, s.set.dayStart)).sort((a, b) => (a.at < b.at ? -1 : 1))
  const p = pushState()
  const [msg, setMsg] = useState('')
  const add = (kind: Knot['kind']) => {
    const id = uid()
    const d = new Date(now + 86400000); d.setHours(15, 0)
    saveKnot(kind === 'med' ? { id, title: '아침 약', at: '09:00', daily: true, kind, travel: 0, prep: 0, done: {} } : { id, title: '약속', at: local(d), daily: false, kind: 'appt', travel: 30, prep: 30, done: {} })
    nav.go({ v: 'knot', id })
  }
  return (
    <Page title="약과 약속" lead="때가 정해진 일만 여기에 묶어 둬요." dye="somok" night={night} onBack={nav.back}
      foot={s.knots.length && host.files ? <button className="btn" onClick={async () => { const ok = await saver.save('haru.ics', new Blob([toICS([...meds, ...appts], new Date())], { type: 'text/calendar' })); if (ok) setMsg('받은 파일을 열면 폰 달력에 알람까지 들어가요.') }}>폰 달력에 알람 넣기</button> : undefined}>
      <h2>매일</h2>
      <ul className="rows">{meds.map((k) => {
        const at = k.done[key]
        return <li key={k.id}><button className="row-main" onClick={() => nav.go({ v: 'knot', id: k.id })}><div><b>{k.title}</b><span>{at ? `오늘 ${clock(at)}에 ${k.kind === 'med' ? '먹었어요' : '했어요'}` : whenText({ at: k.at, daily: true })}</span></div></button>
          {!at && <button className="btn sm line" onClick={() => { sfx.fold(); doneKnot(k.id, Date.now()) }}>{k.kind === 'med' ? '먹었어요' : '했어요'}</button>}</li>
      })}</ul>
      {meds.some((k) => k.kind === 'med' && !k.done[key]) && <p className="note">먹었는지 헷갈리는데 기록이 없다면, 한 번 더 먹기 전에 약통부터 확인하세요. 그래도 모르겠으면 약사에게 물어보세요.</p>}
      <button className="text" onClick={() => add('med')}><Icon n="plus" s={18} />매일 먹는 약 묶기</button>
      <h2>약속</h2>
      <ul className="rows">{appts.map((k) => { const o = occurrence(k, now, s.set.dayStart)!; return <li key={k.id}><button className="row-main" onClick={() => nav.go({ v: 'knot', id: k.id })}><div><b>{k.title}</b><span>{whenText(k)} · {span(o.at - now)} 뒤</span></div><Icon n="next" s={18} /></button></li> })}</ul>
      <button className="text" onClick={() => add('appt')}><Icon n="plus" s={18} />약속 묶기</button>
      {msg && <p className="note" role="status">{msg}</p>}
      {p !== 'none' && <label className="switch"><input type="checkbox" id="push" checked={s.set.push} onChange={async (e) => { const on = await togglePush(e.target.checked); setSet({ push: on }); setMsg(on ? '이 매듭들의 때에만 알려 드려요.' : e.target.checked ? '이 기기에서는 알림을 켤 수 없었어요. 폰 달력을 써 보세요.' : '') }} /><span>때가 되면 이 기기로 알리기<small>{p === 'local' ? '앱이 열려 있을 때만 울려요. 꺼져 있을 때도 받으려면 폰 달력에 넣어 두세요.' : '언제 울릴지만 서버에 보내고, 무슨 일인지는 이 기기에만 있어요.'}</small></span></label>}
    </Page>
  )
}

export function KnotEdit({ s, id, night, nav }: { s: State; id: string; night: boolean; nav: Nav }) {
  const k0 = s.knots.find((k) => k.id === id)
  const [k, setK] = useState<Knot | undefined>(k0)
  if (!k) return <Page title="지워진 매듭이에요" dye="somok" night={night} onBack={nav.back} />
  const set = (f: Partial<Knot>) => setK({ ...k, ...f })
  const start = k.daily ? null : occurrence(k, Date.now(), s.set.dayStart)
  const Step = ({ id, name, v, on }: { id: string; name: string; v: number; on: (n: number) => void }) => (
    <div className="stepper"><span id={id}>{name}</span><button aria-label={name + ' 줄이기'} onClick={() => on(Math.max(0, v - 10))}>−</button><b aria-labelledby={id}>{v}분</b><button aria-label={name + ' 늘리기'} onClick={() => on(v + 10)}>+</button></div>
  )
  return (
    <Page title={k.kind === 'med' ? '약 매듭' : '매듭 고치기'} dye="somok" night={night} onBack={nav.back}
      foot={<button className="btn" disabled={!k.title.trim() || !k.at} onClick={() => { saveKnot({ ...k, title: k.title.trim() }); sfx.fold(); nav.back() }}>묶기</button>}>
      <div className="fields">
        <label htmlFor="k-t">이름</label><input id="k-t" value={k.title} onChange={(e) => set({ title: e.target.value })} maxLength={40} />
        <label htmlFor="k-at">때</label>{k.daily ? <input id="k-at" type="time" value={k.at} onChange={(e) => set({ at: e.target.value })} /> : <input id="k-at" type="datetime-local" value={k.at} onChange={(e) => set({ at: e.target.value })} />}
      </div>
      {!k.daily && <><Step id="s-tr" name="가는 데" v={k.travel} on={(travel) => set({ travel })} /><Step id="s-pr" name="준비하는 데" v={k.prep} on={(prep) => set({ prep })} />
        {start && <p className="note">{clock(start.leave)}에 나서고, {clock(start.ready)}부터 준비하면 돼요. 준비는 생각보다 오래 걸려서 1.5배로 잡았어요.</p>}</>}
      <button className="text" onClick={() => { removeKnot(k.id); nav.back() }}>매듭 풀기</button>
    </Page>
  )
}
