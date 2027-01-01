import { useMemo, useState } from 'react';
import type { DayLog, State } from '../../shared/types.ts';
import { addDays, dow, lastDom, lifeDay, minOfDay, span, weekday } from '../../shared/time.ts';
import { sayScene, sceneOf, THING, THING_NAME, type Thing } from '../../shared/scene.ts';
import { SKY } from '../../shared/plan.ts';
import { factor, insights } from '../../shared/calibrate.ts';
import { toast, useSnap } from '../store.ts';
import { Picture } from '../art/Stage.tsx';
import { Btn, copy, Icon, openSheet, Sheet, canSave, saveFile } from '../ui.tsx';
import { Glyph } from './Day.tsx';

const firstDay = (s: State, today: string) => [s.me.onboarded?.slice(0, 10), ...Object.keys(s.days)].filter((x): x is string => !!x).sort()[0] ?? today;

function Month({ ym, first, today }: { ym: string; first: string; today: string }) {
  const { s } = useSnap();
  const days = Array.from({ length: lastDom(+ym.slice(0, 4), +ym.slice(5)) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  return (
    <div className="grid" role="list">
      {Array.from({ length: dow(days[0]) }, (_, i) => <span key={'b' + i} aria-hidden />)}
      {days.map((d) => d >= first && d <= today ? (
        <button type="button" role="listitem" key={d} className={d === today ? 'today' : ''} aria-label={`${+d.slice(8)}일, ${sayScene(sceneOf(d, s.days[d]))}`} onClick={() => openSheet({ k: 'day', date: d })}>
          <Picture scene={sceneOf(d, s.days[d])} ratio={1.3} hz={0.58} fg={0.84} /><b>{+d.slice(8)}</b>
        </button>
      ) : <span key={d} className="blank"><b>{+d.slice(8)}</b></span>)}
    </div>
  );
}

export function AlbumPage() {
  const { s, now } = useSnap();
  const today = lifeDay(now, s.me);
  const [ym, setYm] = useState(today.slice(0, 7));
  const first = firstDay(s, today);
  const [y, m] = ym.split('-').map(Number);
  const shift = (n: number) => setYm(addDays(ym + '-15', n * 30).slice(0, 7));
  const ins = useMemo(() => insights(s), [s]);
  // 달이 막 바뀌었을 때 그림첩이 텅 비어 보이지 않게, 지난달을 함께 펼쳐둔다
  const prev = ym === today.slice(0, 7) && +today.slice(8) <= 10 ? addDays(ym + '-01', -1).slice(0, 7) : '';
  const both = !!prev && prev >= first.slice(0, 7);
  return (
    <div className="page">
      <header className="page-h"><h1>그림첩</h1></header>
      <div className="month">
        <Btn look="icon" aria-label="이전 달" disabled={ym <= first.slice(0, 7)} onClick={() => shift(-1)}><Icon n="left" /></Btn>
        <h2>{y}년 {m}월</h2>
        <Btn look="icon" aria-label="다음 달" disabled={ym >= today.slice(0, 7)} onClick={() => shift(1)}><Icon n="right" /></Btn>
      </div>
      <Month ym={ym} first={first} today={today} />
      <p className="note">{first < today ? '아무것도 못 한 날에도 날씨가 있고 땅이 있어요. 빈 날은 없어요.' : '오늘 첫 장이 그려지고 있어요. 한 일이 생길 때마다 풍경에 하나씩 늘어나요.'}</p>
      {both && <section><h2>{+prev.slice(5)}월</h2><Month ym={prev} first={first} today={today} /></section>}

      {ins.length > 0 && <section><h2>나에 대해 알게 된 것</h2><ul className="ins">{ins.map((i) => <li key={i.key}><b>{i.text}</b><p>{i.sub}</p></li>)}</ul></section>}
      <section>
        <h2>진료나 상담에 가져갈 한 장</h2>
        <p className="note">“그동안 어땠어요?”에 답하기 어려울 때. 지난 4주의 기록을 한 장으로 정리해요.</p>
        <Btn className="full" onClick={() => openSheet({ k: 'clinic' })}><Icon n="copy" size={20} />한 장 만들기</Btn>
      </section>
    </div>
  );
}

export const tally = (log?: DayLog): { k: Thing; n: number; what: string[] }[] => {
  const m = new Map<Thing, string[]>();
  for (const e of log?.ev ?? []) {
    const k = e.type === 'care' ? 'flower' : e.type === 'rest' ? 'fire' : e.type === 'done' || e.type === 'part' ? THING[e.cat ?? 'work'] : null;
    if (k) m.set(k, [...(m.get(k) ?? []), e.title ?? '']);
  }
  return [...m].map(([k, what]) => ({ k, n: what.length, what }));
};
export function DaySheet({ date }: { date: string }) {
  const { s } = useSnap();
  const log = s.days[date];
  const xs = tally(log);
  const save = async () => {
    const c = document.querySelector<HTMLCanvasElement>('.day-pic');
    c?.toBlob(async (b) => {
      if (!b) return;
      const f = new File([b], `haru-${date}.png`, { type: 'image/png' });
      if (!__DEMO__ && navigator.canShare?.({ files: [f] })) return void navigator.share({ files: [f] }).catch(() => {});
      await saveFile(f.name, b);
    }, 'image/png');
  };
  return (
    <Sheet title={`${+date.slice(5, 7)}월 ${+date.slice(8)}일 ${weekday(date)}요일`} foot={canSave() && <Btn onClick={() => void save()}>그림 저장하기</Btn>}>
      <Picture scene={sceneOf(date, log)} ratio={1.16} hz={0.56} fg={0.82} className="day-pic" />
      {log?.line && <p className="day-line">{log.line}</p>}
      {log?.sky && <p className="note">마음 날씨는 {SKY[log.sky].name}</p>}
      {xs.length ? <ul className="rows">{xs.map((x) => <li key={x.k}><Glyph k={x.k} /><span className="grow"><b>{THING_NAME[x.k][0]} {x.n}{THING_NAME[x.k][1]}</b><small>{x.what.join(', ')}</small></span></li>)}</ul> : <p className="lead">쉬어간 날이에요. 이런 날도 풍경이 돼요.</p>}
    </Sheet>
  );
}

const WHYN: Record<string, string> = { big: '너무 커 보임', where: '어디서부터인지 모름', fear: '불안하거나 하기 싫음', tired: '기운 없음', perfect: '잘하고 싶음', away: '딴 데로 샘' };
/** 진단 없이, 있었던 일만 센다 */
export function clinicText(s: State, today: string): string {
  const from = addDays(today, -27);
  const ds = Object.values(s.days).filter((d) => d.date >= from && d.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const ev = ds.flatMap((d) => d.ev);
  const done = ev.filter((e) => e.type === 'done' || e.type === 'part');
  const L: string[] = [`지난 4주 기록 (${from} ~ ${today})`, '', `기록이 있는 날: 28일 중 ${ds.filter((d) => d.sky || d.ev.length).length}일`];
  const sk = ds.filter((d) => d.sky);
  if (sk.length) L.push(`아침에 고른 기운: ${(['clear', 'cloud', 'grey', 'rain', 'fog'] as const).map((k) => [SKY[k].name, sk.filter((d) => d.sky === k).length] as const).filter((x) => x[1]).map(([n, c]) => `${n} ${c}일`).join(', ')}`);
  const w = [0, 1, 2, 3].map((i) => done.filter((e) => e.t >= addDays(from, i * 7) && e.t < addDays(from, i * 7 + 7)).length);
  L.push(`마친 일: ${done.length}개 (주별 ${w.join(' → ')})`);
  const st = ds.flatMap((d) => d.ev.find((e) => e.type === 'start' || e.type === 'done') ?? []).map((e) => minOfDay(e.t)).sort((a, b) => a - b);
  if (st.length >= 3) L.push(`하루 중 첫 일을 시작한 시각(중앙값): ${Math.floor(st[st.length >> 1] / 60)}시 ${st[st.length >> 1] % 60}분`);
  if (done.filter((e) => e.min && e.est).length >= 5) L.push(`예상 시간 대비 실제: ${factor(s.days).toFixed(1)}배`);
  const why = new Map<string, number>();
  for (const e of ev) if (e.type === 'stuck' && e.why) why.set(e.why, (why.get(e.why) ?? 0) + 1);
  if (why.size) L.push(`막혔을 때 고른 이유: ${[...why].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${WHYN[k] ?? k} ${n}번`).join(', ')}`);
  for (const m of s.me.meds) L.push(`${m.name}: 먹었다고 적은 날 ${new Set(ev.filter((e) => e.type === 'care' && e.id === m.id).map((e) => e.t.slice(0, 10))).size}일`);
  const foc = done.reduce((a, e) => a + (e.min ?? 0), 0);
  if (foc) L.push(`집중해서 보낸 시간: ${span(foc)}`);
  return L.join('\n');
}
export function ClinicSheet() {
  const { s, now } = useSnap();
  const [q, setQ] = useState('');
  const t = clinicText(s, lifeDay(now, s.me)) + (q.trim() ? `\n\n물어보고 싶은 것\n${q.trim()}` : '');
  return (
    <Sheet title="지난 4주" foot={<><Btn look="main" onClick={async () => toast((await copy(t)) ? '복사했어요' : '길게 눌러 복사해 주세요')}>복사하기</Btn>{!__DEMO__ && <Btn onClick={() => print()}>인쇄</Btn>}</>}>
      <pre className="clinic">{t}</pre>
      <label className="lab">물어보고 싶은 것 (잊기 전에)<textarea className="field" rows={3} value={q} onChange={(e) => setQ(e.target.value)} placeholder="약 먹고 입이 말라요 / 오후에 기운이 빠져요" /></label>
      <p className="note">앱에 남은 기록만 센 것이고 진단이 아니에요. 기록하지 않은 날은 빠져 있어요.</p>
    </Sheet>
  );
}
