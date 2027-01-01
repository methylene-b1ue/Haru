import { createElement, useMemo, useRef, useState } from 'react'
import type { Safety, State } from '../engine/types'
import { LIBRARY } from '../engine/library'
import { PHQ, PHQ_OPT, insights, median, phqBand, visitRows } from '../engine/insights'
import { GRADE, REFS, STRATEGIES, byStrategy, type Strategy } from '../engine/evidence'
import { addNote, addPhq, heal, removeNote, replaceAll, setSafety, setSet, wipe } from '../engine/store'
import { HOUR, clock, dateLabel, dayKey } from '../engine/time'
import { Icon, Page, copy, saver, type Nav } from './bits'
import { isRisk } from '../engine/risk'
import { host } from './host'
import { sfx } from './sound'

export function Menu({ night, nav, s }: { night: boolean; nav: Nav; s: State }) {
  const n = s.items.filter((i) => !i.done && !i.drawer).length
  const rows: [string, string, string][] = [
    ['today', '오늘', '지금까지 꿰맨 조각과 이야기'],
    ['album', '하루첩', '이어 붙인 날들'],
    ['basket', '바구니', n ? `${n}가지가 들어 있어요` : '꺼내 놓은 일들'],
    ['knots', '약과 약속', '때가 정해진 일'],
    ['me', '나 사용설명서', '내가 언제, 어떻게 움직이는지'],
    ['visit', '진료 메모', '의사에게 보여 줄 한 장'],
    ['why', '방법과 근거', '왜 이렇게 만들었는지'],
    ['settings', '설정', '소리, 글자 크기, 기록 옮기기'],
  ]
  return (
    <Page title="더 보기" dye="jjok" night={night} onBack={nav.back}>
      <ul className="doors">{rows.map(([v, t, d]) => <li key={v}><button onClick={() => nav.go({ v })}><b>{t}</b><span>{d}</span></button></li>)}</ul>
      <button className="crisis-link" onClick={() => nav.go({ v: 'crisis' })}><b>지금 위험할 때</b><span>24시간 전화와 내가 적어 둔 계획</span></button>
    </Page>
  )
}

export function Manual({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const xs = useMemo(() => insights(s), [s])
  const mine = s.kind.filter((k) => k.reply).slice(-3).reverse()
  return (
    <Page title="나 사용설명서" lead={xs.length ? '기록에서 보인 경향이에요. 정답은 아니고, 바뀌기도 해요.' : '며칠 더 쌓이면 여기에 내가 움직이는 방식이 적혀요.'} dye="ssuk" night={night} onBack={nav.back}>
      {xs.map((x) => <article className="insight" key={x.id}><h2>{x.title}</h2><p>{x.body}</p><small>{x.basis}</small></article>)}
      {!xs.length && <p className="note">사흘 이상, 열 조각이 넘으면 첫 장이 써져요. 어느 시간에 잘 움직이는지, 예상보다 얼마나 더 걸리는지, 무엇이 무엇을 부르는지 같은 것들이요.</p>}
      {mine.length > 0 && <><h2>내가 나에게 해 준 말</h2>{mine.map((k) => <blockquote key={k.id}>{k.reply}</blockquote>)}</>}
    </Page>
  )
}

const hm = (t: number) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
/** 진료 메모. 해석하지 않고 센 것만 보여 준다. */
export function Visit({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const now = Date.now(), today = dayKey(now, s.set.dayStart)
  const [n, setN] = useState(14)
  const [t, setT] = useState('')
  const [msg, setMsg] = useState('')
  const rows = useMemo(() => visitRows(s, today, n), [s, n, today])
  const seen = rows.filter((r) => r.first !== null)
  const off = (ms: number, key: string) => (ms - (new Date(key + 'T00:00').getTime() + s.set.dayStart * HOUR)) / (24 * HOUR)
  const firsts = seen.map((r) => off(r.first!, r.key))
  const midFirst = seen.length >= 3 ? new Date(new Date('2000-01-01T00:00').getTime() + s.set.dayStart * HOUR + median(firsts) * 24 * HOUR) : null
  const meds = s.knots.some((k) => k.kind === 'med')
  const phq = s.phq[s.phq.length - 1]
  const sum = phq?.answers.reduce((a, b) => a + b, 0) ?? 0
  const text = () => [
    `[하루] 최근 ${n}일 기록 (${dateLabel(today)})`,
    `앱을 연 날 ${seen.length}일`,
    midFirst ? `하루를 시작한 때(가운데값) ${clock(midFirst)}` : '',
    `식사 기록이 있는 날 ${seen.filter((r) => r.meals).length}일`, meds ? `약 기록이 있는 날 ${seen.filter((r) => r.med).length}일` : '',
    `바깥에 나간 기록이 있는 날 ${seen.filter((r) => r.out).length}일`,
    phq ? `PHQ-9 ${sum}점 (${dateLabel(dayKey(phq.at))}), 9번 문항 ${phq.answers[8]}점` : '',
    s.notes.length ? '\n하고 싶은 말' : '', ...s.notes.map((x) => `- ${x.text} (${dateLabel(dayKey(x.at))})`),
    '\n기록이 없는 날은 하지 않은 날이 아니라 모르는 날입니다.',
  ].filter(Boolean).join('\n')
  return (
    <Page title="진료 메모" lead="3분 안에 다 말하지 않아도 되게, 미리 적어 두는 곳이에요." dye="ok" night={night} onBack={nav.back} className="wide visit"
      foot={<div className="pair"><button className="btn" onClick={async () => setMsg((await copy(text())) ? '글로 복사했어요.' : '복사하지 못했어요.')}>글로 복사</button>{host.print && self === top && <button className="btn line" onClick={() => print()}>인쇄하기</button>}</div>}>
      <section className="noprint"><label className="h" htmlFor="v-note">의사에게 하고 싶은 말</label>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { addNote(t.trim(), Date.now()); setT(''); sfx.tap(); if (isRisk(t)) nav.go({ v: 'crisis' }) } }}><input id="v-note" value={t} onChange={(e) => setT(e.target.value)} placeholder="예: 약 먹고 오후에 입이 말라요" maxLength={140} /><button className="btn sm" disabled={!t.trim()}>적기</button></form></section>
      {s.notes.length > 0 && <ul className="rows">{s.notes.map((x) => <li key={x.id}><div><b>{x.text}</b><span>{dateLabel(dayKey(x.at))}</span></div><button className="text noprint" onClick={() => removeNote(x.id)}>지우기</button></li>)}</ul>}

      <div className="seg noprint" role="group" aria-label="기간">{[14, 28].map((x) => <button key={x} aria-pressed={n === x} onClick={() => setN(x)}>최근 {x / 7}주</button>)}</div>
      {seen.length === 0 ? <p className="note">아직 기록이 없어요.</p> : <>
        <dl className="facts">
          {midFirst && <div><dt>하루를 시작한 때</dt><dd>{clock(midFirst)}</dd></div>}
          <div><dt>식사 기록</dt><dd>{seen.filter((r) => r.meals).length}<small>/{seen.length}일</small></dd></div>
          {meds && <div><dt>약 기록</dt><dd>{seen.filter((r) => r.med).length}<small>/{seen.length}일</small></dd></div>}
          <div><dt>바깥에 나감</dt><dd>{seen.filter((r) => r.out).length}<small>/{seen.length}일</small></dd></div>
        </dl>
        <table className="vt"><caption>앱을 처음 연 때부터 마지막으로 쓴 때까지. 깨어 있던 시간을 어림하는 자료예요.</caption>
          <thead><tr><th scope="col">날짜</th><th scope="col" className="ax"><span>{s.set.dayStart}시</span><span>{(s.set.dayStart + 8) % 24}시</span><span>{(s.set.dayStart + 16) % 24}시</span></th><th scope="col">식사</th>{meds && <th scope="col">약</th>}<th scope="col">바깥</th></tr></thead>
          <tbody>{rows.map((r) => {
            const a = r.first === null ? 0 : Math.max(0, off(r.first, r.key)), b = r.last === null ? 0 : Math.min(1, off(r.last, r.key))
            return <tr key={r.key} className={r.first === null ? 'none' : ''}><th scope="row">{+r.key.slice(5, 7)}/{+r.key.slice(8)}</th>
              <td className="rg">{r.first === null ? <span className="nil">기록 없음</span> : <><i style={{ left: a * 100 + '%', width: Math.max(1.2, (b - a) * 100) + '%' }} /><span>{hm(r.first)}–{hm(r.last!)}</span></>}</td>
              <td>{r.first === null ? '' : r.meals || '–'}</td>{meds && <td>{r.first === null ? '' : r.med ? '✓' : '–'}</td>}<td>{r.first === null ? '' : r.out ? '✓' : '–'}</td></tr>
          })}</tbody></table>
        <p className="note">기록이 없는 날은 하지 않은 날이 아니라 모르는 날이에요.</p></>}

      <h2>우울 정도 스스로 재기</h2>
      {phq && <p className="phq"><b>{sum}점</b> <span>{phqBand(sum)} · {dateLabel(dayKey(phq.at))}</span></p>}
      <p className="note">PHQ-9는 병원에서 널리 쓰는 설문이에요. 점수는 진단이 아니고, 의사와 이야기할 때 쓰는 자료예요.</p>
      <button className="btn line sm noprint" onClick={() => nav.go({ v: 'phq' })}>아홉 문항 답하기</button>
      {msg && <p role="status" className="note noprint">{msg}</p>}
    </Page>
  )
}

export function Phq9({ night, nav }: { night: boolean; nav: Nav }) {
  const [a, setA] = useState<number[]>([])
  const i = a.length
  const pick = (v: number) => {
    const n = [...a, v]
    sfx.tap()
    if (n.length < 9) { setA(n); return }
    addPhq(n, Date.now())
    nav.back()
    if (n[8] > 0) setTimeout(() => nav.go({ v: 'crisis' }), 60)
  }
  return (
    <Page title={PHQ[Math.min(8, i)]} lead="지난 2주 동안, 이런 일로 얼마나 자주 힘들었나요?" dye="ok" night={night} onBack={() => (i ? setA(a.slice(0, -1)) : nav.back())} className="phq9">
      <div className="opts">{PHQ_OPT.map((o, v) => <button key={o} onClick={() => pick(v)}>{o}</button>)}</div>
      <p className="note">{i + 1}번째, 모두 아홉 개예요. 문항은 한국어로 옮긴 것이에요.</p>
    </Page>
  )
}

const LINES: [string, string, string][] = [
  ['109', '자살예방상담전화', '24시간, 이름을 말하지 않아도 돼요'],
  ['sms', '109로 문자 보내기', '전화가 어려우면 글로 해도 돼요. 똑같이 24시간이에요'],
  ['1577-0199', '정신건강위기상담전화', '24시간, 가까운 정신건강복지센터로 이어져요'],
  ['119', '긴급', '지금 다쳤거나, 바로 도움이 필요할 때'],
]
/** 위험할 때. 화면 맨 위가 전화번호다. 설명은 그다음. */
export function Crisis({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const x: Safety = s.safety ?? { signs: '', calm: '', people: '', reason: '' }
  const has = Object.values(x).some(Boolean)
  const [edit, setEdit] = useState(false)
  const [d, setD] = useState(x)
  const Q: [keyof Safety, string, string][] = [
    ['signs', '위험해지고 있다는 신호', '예: 사흘 넘게 못 자고 혼자 있을 때'],
    ['calm', '그 순간을 넘기게 해 준 것', '예: 찬물에 손 씻기, 편의점까지 걷기'],
    ['people', '연락할 사람과 번호', '예: 언니 010-…'],
    ['reason', '붙잡아 주는 것', '예: 고양이, 봄에 가기로 한 여행'],
  ]
  return (
    <Page title="지금 혼자 있지 않아도 돼요" lead="죽고 싶은 마음은 지나가기도 해요. 지나갈 때까지 같이 있어 줄 사람과 연결될 수 있어요." dye="somok" night={night} onBack={nav.back}>
      <ul className="calls">{LINES.map(([n, t, e]) => n === 'sms' ? <li key={n}><a href="sms:109"><Icon n="text" /><div><b className="t">{t}</b><small>{e}</small></div></a></li>
        : <li key={n}><a href={'tel:' + n.replace(/-/g, '')}><Icon n="phone" /><div><b>{n}</b><span>{t}</span><small>{e}</small></div></a></li>)}</ul>
      {__SINGLE__ && <p className="note">눌러도 전화로 넘어가지 않으면, 전화 앱에서 번호를 직접 눌러 주세요.</p>}
      <p className="note">카카오톡이 편하면 <a href="https://www.129.go.kr/etc/madlan" target="_blank" rel="noreferrer">마들랜</a>에서 이야기할 수 있어요. 스스로 다치게 할 만한 물건이 가까이 있다면, 손이 닿지 않는 곳으로 옮기거나 다른 방으로 가세요.</p>
      <h2>내가 적어 둔 계획</h2>
      {edit ? <>{Q.map(([k, l, p]) => <div className="fields" key={k}><label htmlFor={'sf-' + k}>{l}</label><textarea id={'sf-' + k} rows={2} value={d[k]} placeholder={p} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></div>)}<button className="btn" onClick={() => { setSafety(d); setEdit(false) }}>적어 두기</button></>
        : <>{has ? <dl className="plan">{Q.filter(([k]) => x[k]).map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{x[k]}</dd></div>)}</dl> : <p className="note">괜찮은 날에 미리 적어 두면, 힘든 날의 내가 볼 수 있어요. 가능하면 의사나 상담사와 함께 적으세요.</p>}
          <button className="btn line sm" onClick={() => { setD(x); setEdit(true) }}>{has ? '고치기' : '적어 두기'}</button></>}
    </Page>
  )
}

const Ref = ({ k }: { k: string }) => { const r = REFS[k]; return <li><a href={'https://doi.org/' + r.doi} target="_blank" rel="noreferrer">{r.a} ({r.y})</a>. {r.t}. <i>{r.j}</i></li> }
const Card = ({ x, open }: { x: Strategy; open?: boolean }) => (
  <details className="ev" open={open}><summary><b>{x.name}</b><span>{x.where}</span></summary>
    <p>{x.plain}</p><p className={'grade ' + x.grade}><b>{GRADE[x.grade].name}</b> {GRADE[x.grade].note}</p>
    <h3>연구에서는</h3><p>{x.found}</p><h3>한계는</h3><p>{x.limit}</p><ol>{x.refs.map((k) => <Ref key={k} k={k} />)}</ol></details>
)
export function Why({ id, night, nav }: { id?: string; night: boolean; nav: Nav }) {
  const one = id ? byStrategy.get(id) : undefined
  if (one) return (
    <Page title={one.name} lead={one.plain} dye="ssuk" night={night} onBack={nav.back}>
      <p className={'grade ' + one.grade}><b>{GRADE[one.grade].name}</b> {GRADE[one.grade].note}</p>
      <h2>연구에서는</h2><p>{one.found}</p><h2>한계는</h2><p>{one.limit}</p><ol className="refs">{one.refs.map((k) => <Ref key={k} k={k} />)}</ol>
      <button className="text" onClick={() => nav.go({ v: 'why' })}>다른 방법과 근거 모두 보기</button>
    </Page>
  )
  return (
    <Page title="방법과 근거" lead="쓰는 방법마다 무엇이 확인됐고, 무엇은 아직인지 같이 적었어요." dye="ssuk" night={night} onBack={nav.back}>
      {STRATEGIES.map((x) => <Card key={x.id} x={x} />)}
      <p className="note">하루는 의료기기가 아니고, 진단이나 치료를 대신하지 않아요. 약과 치료에 관한 결정은 의사와 함께하세요.</p>
    </Page>
  )
}

export function Setup({ s, night, nav }: { s: State; night: boolean; nav: Nav }) {
  const [msg, setMsg] = useState('')
  const [sure, setSure] = useState(false)
  const f = useRef<HTMLInputElement>(null)
  const T = ({ k, t, d }: { k: 'sound' | 'haptic' | 'calm' | 'big'; t: string; d: string }) => <label className="switch"><input type="checkbox" id={'set-' + k} checked={s.set[k]} onChange={(e) => { setSet({ [k]: e.target.checked }); if (k === 'sound' && e.target.checked) setTimeout(sfx.sewn, 30) }} /><span>{t}<small>{d}</small></span></label>
  return (
    <Page title="설정" dye="jjok" night={night} onBack={nav.back}>
      <T k="sound" t="소리" d="조각을 꿰맬 때 나는 줄 뜯는 소리" /><T k="haptic" t="진동" d="진동이 되는 기기에서만" />
      <T k="calm" t="움직임 줄이기" d="천이 접히고 꿰매지는 모습을 건너뛰어요" /><T k="big" t="큰 글자" d="모든 글자를 키워요" />
      <div className="fields"><label htmlFor="ds">하루가 바뀌는 때</label><select id="ds" value={s.set.dayStart} onChange={(e) => setSet({ dayStart: +e.target.value })}>{[3, 4, 5, 6, 7, 8].map((h) => <option key={h} value={h}>아침 {h}시</option>)}</select></div>
      <h2>나에게 맞지 않는 일</h2><p className="note">끄면 다시 권하지 않아요.</p>
      <div className="chips">{LIBRARY.map((t) => { const on = !s.set.hidden.includes(t.id); return <button key={t.id} aria-pressed={on} className={on ? 'on' : ''} onClick={() => setSet({ hidden: on ? [...s.set.hidden, t.id] : s.set.hidden.filter((x) => x !== t.id) })}>{t.name}</button> })}</div>
      <h2>내 기록</h2><p className="note">{host.place === 'device' ? '모든 기록은 이 기기 안에 있어요. 폰을 바꾸거나 브라우저 기록을 지우기 전에 파일로 옮겨 두세요.' : '기록은 내 Claude 계정의 비공개 공간에 저장돼요. 다른 기기에서 열어도 이어지고, 이 페이지를 함께 보는 사람에게도 보이지 않아요.'}</p>
      <div className="pair">{host.files && <button className="btn sm line" onClick={async () => { if (await saver.save(`haru-${dayKey(Date.now())}.json`, new Blob([JSON.stringify(s)], { type: 'application/json' }))) setMsg('파일로 옮겼어요.') }}>파일로 옮기기</button>}
        <button className="btn sm line" onClick={() => f.current?.click()}>파일에서 가져오기</button></div>
      <input ref={f} type="file" id="import" accept="application/json,.json" hidden onChange={async (e) => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; try { const h = heal(JSON.parse(await x.text())); if (!h) throw 0; replaceAll(h); setMsg('기록을 가져왔어요.') } catch { setMsg('하루에서 만든 파일이 아니에요. 지금 기록은 그대로예요.') } }} />
      {sure ? <div className="sure"><p>모든 천과 기록이 지워지고 되돌릴 수 없어요.</p><div className="pair"><button className="btn sm" onClick={() => { wipe(); nav.reset() }}>모두 지우기</button><button className="btn sm line" onClick={() => setSure(false)}>그대로 두기</button></div></div> : <button className="text" onClick={() => setSure(true)}>기록 모두 지우기</button>}
      {msg && <p role="status" className="note">{msg}</p>}
      {__SINGLE__ && createElement('claude-share', { hidden: true }, <button className="btn line sm">이 페이지를 다른 사람과 쓰기</button>)}
      <p className="note">하루는 의료기기가 아니고, 진단이나 치료를 대신하지 않아요.</p>
    </Page>
  )
}
