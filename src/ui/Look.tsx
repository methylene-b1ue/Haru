import { useMemo, useState } from 'react'
import { AREAS, type Day, type State } from '../engine/types'
import { peekToday, closeDay, capture, removePiece, reopenDay } from '../engine/store'
import { clock, dateLabel, dayKey, keyToDate } from '../engine/time'
import { story } from '../engine/letter'
import { past } from '../engine/korean'
import { isRisk, withoutRisk } from '../engine/risk'
import type { Sky } from '../engine/sun'
import { NOON } from '../engine/render'
import { DYES } from '../engine/dyes'
import { Cloth, Swatch, clothImage } from './Cloth'
import { Icon, Page, saver, type Nav } from './bits'
import { calmMotion, useAwake } from './hooks'
import { allowMotion, canTilt, faceDown, watchTilt } from './sensors'
import { host } from './host'
import { sfx } from './sound'
import { useEffect } from 'react'

const shareDay = (d: Day, light: Sky | typeof NOON) => async () => {
  const b = await clothImage(d, dateLabel(d.key), d.note || story(d)[0], light)
  await saver.save(`haru-${d.key}.png`, b)
}

/** 하루 한 장. 조각을 누르면 그 장면이 뜬다. */
export function DayView({ s, k, sky, night, nav }: { s: State; k?: string; sky: Sky; night: boolean; nav: Nav }) {
  const now = Date.now(), today = dayKey(now, s.set.dayStart), key = k ?? today
  const d: Day = s.days[key] ?? { key, opened: now, last: now, thread: null, posture: null, pieces: [], skips: {} }
  const [f, setF] = useState<string | null>(null)
  const light = key === today ? sky : NOON
  const ps = [...d.pieces].sort((a, b) => a.at - b.at)
  const p = ps.find((x) => x.id === f)
  const isToday = key === today
  return (
    <main className="dayview">
      <div className="dayview-c"><Cloth day={d} light={light} focus={f} onPick={setF} label={`${dateLabel(key)}의 조각보, ${ps.length}조각`} />
        <div className="bar"><button className="tag sq" aria-label="뒤로" onClick={nav.back}><Icon n="back" /></button>{host.files && <button className="tag" onClick={shareDay(d, light)}><Icon n="share" s={18} />간직하기</button>}</div>
        {p && <div className="pick" role="status"><b>{p.how === 'bit' ? p.label : past(p.label)}</b><span>{clock(p.at)}</span></div>}
      </div>
      <section className="dayview-b">
        <h1>{isToday ? '오늘' : dateLabel(key)}</h1>
        <div className="story">{story(d, s.items).map((x, i) => <p key={i}>{x}</p>)}{d.note && <blockquote>{d.note}</blockquote>}</div>
        {ps.length > 0 && <ul className="rows tight">{ps.map((x) => (
          <li key={x.id} className={f === x.id ? 'open' : ''}><button className="row-main" onClick={() => setF(f === x.id ? null : x.id)}><i className="dot" style={{ background: DYES[AREAS[x.area].dye].shades[1] }} /><div><b>{x.how === 'already' ? x.label : x.how === 'bit' ? `${x.label}, 한 만큼` : past(x.label)}</b><span>{clock(x.at)}</span></div></button>
            {f === x.id && <button className="text" onClick={() => { removePiece(key, x.id); setF(null) }}>떼기</button>}</li>
        ))}</ul>}
        <div className="acts">{isToday && (d.closed ? <button className="btn line" onClick={() => reopenDay(Date.now())}>맺은 하루 다시 열기</button> : <button className="btn" onClick={() => nav.go({ v: 'night' })}>하루 맺기</button>)}
          <button className="text center" onClick={() => nav.go({ v: 'album' })}>하루첩 보기</button></div>
      </section>
    </main>
  )
}

/** 하루첩. 들르지 않은 날은 세지 않는다. 있는 천끼리 그대로 이어 붙인다. */
export function Album({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const today = dayKey(Date.now(), s.set.dayStart)
  const days = useMemo(() => Object.values(s.days).filter((d) => d.key <= today).sort((a, b) => (a.key < b.key ? 1 : -1)), [s.days])
  const [n, setN] = useState(24)
  const months = useMemo(() => {
    const m = new Map<string, Day[]>()
    days.slice(0, n).forEach((d) => m.set(d.key.slice(0, 7), [...(m.get(d.key.slice(0, 7)) ?? []), d]))
    return [...m]
  }, [days, n])
  return (
    <Page title="하루첩" lead={days.length > 1 ? '같은 천은 한 장도 없어요.' : '내일이면 옆에 한 장이 더 놓여요.'} dye="ok" night={night} onBack={nav.back} className="wide">
      {months.map(([m, ds]) => (
        <section key={m}><h2>{keyToDate(m + '-01').getFullYear()}년 {+m.slice(5)}월</h2>
          <div className="album">{ds.map((d) => <button key={d.key} onClick={() => nav.go({ v: 'today', key: d.key })} aria-label={`${dateLabel(d.key)}, ${d.pieces.length}조각`}><Swatch day={d} light={NOON} /><span>{+d.key.slice(8)}</span></button>)}</div></section>
      ))}
      {days.length > n && <button className="btn line" onClick={() => setN(n + 24)}>더 예전 천 보기</button>}
    </Page>
  )
}

const FIRSTS: { t: string; thing?: string; tip: string }[] = [
  { t: '물 한 모금 마시기', thing: 'water', tip: '물 한 컵을 머리맡에 두고 자면 내일이 쉬워져요.' },
  { t: '커튼 걷기', thing: 'light', tip: '커튼을 손 닿는 만큼만 미리 열어 두어도 좋아요.' },
  { t: '발바닥을 바닥에 대기', tip: '내려앉을 자리의 물건만 치워 두세요.' },
  { t: '물로 입 헹구기', thing: 'teeth', tip: '컵을 세면대 위에 꺼내 두세요.' },
]
/** 하루 맺기. 한 일을 먼저 보고, 내일 일은 맨 마지막에 적고 덮는다(순서에는 이유가 있다). */
export function Night({ s, sky, night, nav }: { s: State; sky: Sky; night: boolean; nav: Nav }) {
  const now = Date.now()
  const d: Day = peekToday(s, now) ?? { key: dayKey(now, s.set.dayStart), opened: now, last: now, thread: null, posture: null, pieces: [], skips: {} }
  const [i, setI] = useState(0)
  const [note, setNote] = useState('')
  const [t, setT] = useState('')
  const [f, setF] = useState(0)
  const [own, setOwn] = useState('')
  if (i === 0) return (
    <main className="dayview">
      <div className="dayview-c tall"><Cloth day={d} light={sky} label={`오늘의 조각보, ${d.pieces.length}조각`} /><div className="bar"><button className="tag sq" aria-label="닫기" onClick={nav.reset}><Icon n="close" /></button></div></div>
      <section className="dayview-b"><h1>오늘은 이런 하루였어요</h1><div className="story">{story(d, s.items).map((x, j) => <p key={j}>{x}</p>)}</div>
        <label className="sr" htmlFor="n-note">오늘에 대해 한 줄</label><input id="n-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="한 줄 남겨도 되고, 안 남겨도 돼요" maxLength={80} />
        <div className="acts"><button className="btn" onClick={() => { if (isRisk(note)) nav.go({ v: 'crisis' }); else setI(1) }}>다음</button></div></section>
    </main>
  )
  if (i === 1) return (
    <Page title="내일의 나에게 넘길 것" lead="구체적으로 적을수록 머리가 빨리 놓아줘요. 없으면 그냥 넘어가요." dye="podo" night={night} onBack={() => setI(0)}
      foot={<button className="btn" onClick={() => { if (isRisk(t)) { capture(withoutRisk(t), Date.now()); nav.go({ v: 'crisis' }); return } if (t.trim()) capture(t, Date.now()); setI(2) }}>{t.trim() ? '넘겼어요' : '없어요'}</button>}>
      <label className="sr" htmlFor="n-dump">내일 할 일</label><textarea id="n-dump" rows={6} value={t} onChange={(e) => setT(e.target.value)} placeholder={'내일 오전에 병원 예약 전화\n빨래 개기'} />
    </Page>
  )
  if (i === 2) {
    const c = FIRSTS[f]
    const text = f < 0 ? own.trim() : c.t
    return (
      <Page title="내일 눈을 뜨면, 이것부터" lead="하나만 정해 두면 아침에 고민할 일이 없어요." dye="podo" night={night} onBack={() => setI(1)}
        foot={<button className="btn" disabled={!text} onClick={() => { if (isRisk(own)) { nav.go({ v: 'crisis' }); return } closeDay(Date.now(), { text, thing: f < 0 ? undefined : c.thing }, note); sfx.close(); setI(3) }}>오늘을 맺을게요</button>}>
        <div className="chips big" role="group" aria-label="내일의 첫 조각">{FIRSTS.map((x, j) => <button key={x.t} aria-pressed={f === j} onClick={() => setF(j)}>{x.t}</button>)}</div>
        <label className="sr" htmlFor="n-own">직접 적기</label><input id="n-own" value={own} onChange={(e) => { setOwn(e.target.value); setF(e.target.value.trim() ? -1 : 0) }} placeholder="다른 것으로 할래요" maxLength={30} />
        {f >= 0 && <p className="note">{c.tip}</p>}
      </Page>
    )
  }
  return <GoodNight nav={nav} />
}
function GoodNight({ nav }: { nav: Nav }) {
  const [down, setDown] = useState(false)
  const [can, setCan] = useState(canTilt)
  useAwake(false)
  useEffect(() => { if (!can) return; return watchTilt((u) => setDown(faceDown(u))) }, [can])
  return (
    <main className={'goodnight' + (down ? ' down' : '') + (calmMotion() ? '' : ' slow')}>
      <div><h1>오늘은 여기까지예요</h1><p>남은 건 내일의 천에 놓으면 돼요.<br />{can ? '이제 폰을 엎어 두세요.' : '이제 화면을 덮으세요.'}</p>
        {can && <button className="text" onClick={async () => setCan(await allowMotion())}>엎으면 화면 끄기</button>}
        <button className="text" onClick={nav.reset}>처음으로</button></div>
    </main>
  )
}
