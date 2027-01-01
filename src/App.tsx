import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Nudge } from '../shared/nudge.ts';
import { lifeDay, minOfDay } from '../shared/time.ts';
import { sceneOf } from '../shared/scene.ts';
import { Stage, dark, type Pose } from './art/Stage.tsx';
import { css } from './art/color.ts';
import type { Palette } from './art/paint.ts';
import { useSnap } from './store.ts';
import { onBanner, reply } from './push.ts';
import { view } from './view.ts';
import { Btn, Icon, openSheet, Toasts, useSheets } from './ui.tsx';
import { begin, Now } from './screens/Now.tsx';
import { Focus, useProgress } from './screens/Focus.tsx';
import { DayPage } from './screens/Day.tsx';
import { CarePage } from './screens/Care.tsx';
import { AlbumPage } from './screens/Album.tsx';
import { Night } from './screens/Night.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { SettingsPage, WhyPage } from './screens/Settings.tsx';
import { Sheets } from './screens/sheets.tsx';

const useHash = () => useSyncExternalStore((f) => (addEventListener('hashchange', f), () => removeEventListener('hashchange', f)), () => location.hash.slice(1).split('?')[0] || 'now');
const TABS = [['now', '지금'], ['day', '하루'], ['care', '챙김'], ['album', '그림첩']] as const;
const PAGES: Record<string, () => React.ReactElement> = { day: DayPage, care: CarePage, album: AlbumPage, setup: SettingsPage, why: WhyPage };

function Banner({ quiet }: { quiet: boolean }) {
  const [n, set] = useState<Nudge | null>(null);
  useEffect(() => onBanner(set), []);
  useEffect(() => {
    if (!n) return;
    const id = setTimeout(() => set(null), 25_000);
    return () => clearTimeout(id);
  }, [n]);
  // 출발 화면이 이미 보이면 같은 말을 겹치지 않는다
  if (!n || (quiet && n.type === 'event')) return null;
  return (
    <div className="banner" role="alert">
      <button type="button" className="banner-t" onClick={() => { location.hash = n.go ?? '#now'; set(null); }}><b>{n.title}</b><span>{n.body}</span></button>
      <div className="row">{n.acts.map((a) => <Btn key={a.a} onClick={() => { reply(a.a, n.id); if (a.a === 'start') location.hash = '#focus'; else if (a.a === 'open') location.hash = n.go ?? '#now'; set(null); }}>{a.t}</Btn>)}<Btn look="icon" aria-label="닫기" onClick={() => set(null)}><Icon n="x" size={18} /></Btn></div>
    </div>
  );
}

export function App() {
  const snap = useSnap();
  const { s, now, x, ready } = snap;
  const hash = useHash();
  const prog = useProgress();
  const [step, setStep] = useState(0);
  const sheets = useSheets();
  const date = lifeDay(now, s.me);
  const focus = s.live.focus;
  const on = !!s.me.onboarded;
  const page = on ? PAGES[hash] : undefined;
  const night = on && hash === 'night';
  const v = useMemo(() => view(s, now, x), [s, now, x]);
  const pose: Pose = (!on || night) && step > 0 ? 'low' : !on || night || (v.k === 'done' && !focus) || v.k === 'closed' ? 'show' : focus ? 'focus' : 'rest';

  const scene = useMemo(() => {
    const sc = sceneOf(date, s.days[date], minOfDay(now));
    // 집중하는 동안 옆에 누가 앉아 있다
    if (focus) return { ...sc, things: [{ k: 'pair' as const }, ...sc.things] };
    if (!on) return { ...sc, seed: 2027, terrain: 'peaks' as const, sky: 'clear' as const, m: 470, things: [{ k: 'house' as const }, { k: 'pine' as const }, { k: 'boat' as const }, { k: 'bird' as const }] };
    return sc;
  }, [date, s.days, now, focus, on]);
  const count = scene.things.filter((t) => t.k !== 'pair').length;

  // 땅의 빛깔이 화면의 바탕색이 된다
  const paint = (p: Palette) => {
    const st = document.documentElement.style;
    st.setProperty('--land', css(p.fore));
    st.setProperty('--sky-ink', p.sky[0][0] * 0.55 + p.sky[1][0] * 0.45 > 0.62 ? '#0d3330' : '#f6f4e6');
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', css(p.sky[0]));
  };
  const isDark = s.me.theme === 'dark' || (s.me.theme === 'auto' && dark(minOfDay(now)));
  useEffect(() => void (document.documentElement.dataset.look = isDark ? 'dark' : 'light'), [isDark]);
  useEffect(() => {
    const t = TABS.find((y) => y[0] === hash)?.[1];
    document.title = focus ? `${focus.title} · 하루` : t && hash !== 'now' ? `${t} · 하루` : '하루';
    scrollTo(0, 0);
    setStep(0);
  }, [hash, focus]);
  // 집중 화면이 아닌데 #focus면 지금으로
  useEffect(() => {
    if (ready && hash === 'focus' && !focus) location.replace('#now');
  }, [hash, focus, ready]);

  if (!ready) return <p className="boot" aria-busy="true">하루</p>;
  const sun = on && !focus && !page && !night && v.k === 'task' ? { label: `해를 올려 ${v.t.title} 시작하기`, onLift: () => begin(v.t, v.p.one?.id === v.t.id ? v.p.one.size : 'base') } : undefined;
  const Page = page;
  return (
    <>
      <Stage scene={scene} pose={pose} progress={prog.p} growKey={`${date}:${count}`} live={!page && !sheets.length} side={page ? 480 : 0} sun={sun} onPalette={paint} />
      <div className={`shell ${page ? 'paged' : ''} ${focus ? 'focusing' : ''}`}>
        <main className="front" inert={!!page && matchMedia('(max-width: 899px)').matches}>
          {!on ? <Welcome i={step} go={setStep} /> : night ? <Night step={step} setStep={setStep} /> : focus ? <Focus over={prog.over} left={prog.left} /> : <Now v={v} />}
        </main>
        {Page && <div className="pane" key={hash}><div className="scroll" tabIndex={-1}><Page /></div></div>}
        {on && (!focus || page) && !night && (
          <nav className="tabs" aria-label="화면">
            {TABS.slice(0, 2).map(([k, t]) => <a key={k} href={'#' + k} aria-current={(hash === k || (k === 'now' && !page)) ? 'page' : undefined}><Icon n={k} />{t}</a>)}
            <button type="button" className="hand" onClick={() => openSheet({ k: 'capture' })}><span><Icon n="pen" /></span>맡기기</button>
            {TABS.slice(2).map(([k, t]) => <a key={k} href={'#' + k} aria-current={hash === k ? 'page' : undefined}><Icon n={k} />{t}{k === 'care' && s.finds.some((f) => !f.del && f.state === 'new') && <em aria-label="새로 찾은 것 있음" />}</a>)}
          </nav>
        )}
      </div>
      <Banner quiet={v.k === 'leave' && !page} />
      <Toasts />
      <Sheets />
    </>
  );
}
