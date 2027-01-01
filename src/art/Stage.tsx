import { useEffect, useMemo, useRef, type PointerEvent as PE } from 'react';
import type { Scene } from '../../shared/scene.ts';
import { sayScene } from '../../shared/scene.ts';
import { geometry, glints, grainTile, paintAll, paintLand, paintSky, palette, sunAt, valley, weather, type Frame, type Geo, type Palette, type Sun } from './paint.ts';
import { css } from './color.ts';

/**
 * 앱 전체의 바탕이 되는 살아 있는 풍경. 하늘 / 해(진짜 버튼) / 땅 / 움직이는 것, 네 겹이다.
 * rest: 해가 골짜기에 걸터앉아 기다린다 · focus: 남은 시간만큼 하늘을 건넌다 · show: 그날의 그림을 보여준다 · low: 땅을 높여 글 쓸 자리를 낸다
 */
export type Pose = 'rest' | 'focus' | 'show' | 'low';
interface Props {
  scene: Scene;
  pose: Pose;
  /** focus에서 지나온 정도 0..1 */
  progress?: number;
  /** 새로 생긴 사물을 자라나게 한다 (바뀔 때마다) */
  growKey?: string;
  live: boolean;
  /** 넓은 화면에서 오른쪽 종이가 가린 폭(px). 해는 가려지지 않은 쪽에 앉는다 */
  side?: number;
  sun?: { label: string; onLift: () => void };
  onPalette?: (p: Palette) => void;
}
interface Cur {
  hz: number;
  fg: number;
  m: number;
  x: number;
  y: number;
  r: number;
}
const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const dark = (m: number) => m >= 1140 || m < 340;
/** 몰입의 빛: 낮에는 새벽에서 노을로, 밤에는 초저녁에서 동트기 전으로 */
export const focusLight = (m: number, p: number): number => (dark(m) ? 1180 + p * 585 : 392 + p * 715);

export function frameFor(pose: Pose, w: number, h: number): { hz: number; fg: number } {
  const wide = w > h * 1.05;
  if (pose === 'focus') return wide ? { hz: 0.5, fg: 0.62 } : { hz: 0.45, fg: 0.57 };
  if (pose === 'low') return wide ? { hz: 0.35, fg: 0.44 } : { hz: 0.29, fg: 0.38 };
  if (pose === 'show') return wide ? { hz: 0.48, fg: 0.6 } : { hz: 0.42, fg: 0.56 };
  return wide ? { hz: 0.46, fg: 0.58 } : h < 640 ? { hz: 0.3, fg: 0.4 } : { hz: 0.375, fg: 0.485 };
}

export function Stage(q: Props) {
  const box = useRef<HTMLDivElement>(null);
  const skyC = useRef<HTMLCanvasElement>(null);
  const landC = useRef<HTMLCanvasElement>(null);
  const liveC = useRef<HTMLCanvasElement>(null);
  const sunEl = useRef<HTMLButtonElement | HTMLDivElement>(null);
  const live = useRef({ q, cur: null as Cur | null, w: 0, h: 0, lift: 0, grow: 1, geo: null as Geo | null, pal: null as Palette | null, raf: 0, last: 0, sig: '', drawn: -1e9, kick: () => {} });
  live.current.q = q;

  useEffect(() => {
    const L = live.current;
    const el = box.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = (r: typeof skyC) => r.current!.getContext('2d')!;
    const size = () => {
      L.w = el.clientWidth;
      L.h = el.clientHeight;
      for (const c of [skyC, landC, liveC]) {
        c.current!.width = Math.round(L.w * dpr);
        c.current!.height = Math.round(L.h * dpr);
      }
      L.cur = null;
      L.sig = '';
      L.kick();
    };
    const target = (): Cur => {
      const { scene, pose, progress = 0 } = L.q;
      const fr = frameFor(pose, L.w, L.h);
      const f: Frame = { w: L.w, h: L.h, ...fr };
      const H = f.hz * f.h;
      const r = clamp(Math.min(L.w * 0.135, L.h * 0.072), 38, 74) * (dark(scene.m) ? 0.86 : 1);
      if (pose === 'focus') {
        const p = clamp(progress);
        const t = 0.1 + p * 0.8;
        const top = L.h * 0.14 + r;
        return { ...fr, m: focusLight(scene.m, p), x: L.w * t, y: H + r * 0.5 - Math.sin(Math.PI * clamp(0.1 + p * 0.94)) * (H + r * 0.5 - top) + (p > 0.96 ? ((p - 0.96) / 0.04) * r * 1.1 : 0), r };
      }
      if (pose === 'show' || pose === 'low') {
        const s = sunAt(scene, f);
        return { ...fr, m: scene.m, x: s.x, y: s.y, r: s.r };
      }
      const g = geometry(scene, f);
      const wide = L.w > L.h * 1.05;
      const side = wide ? (L.q.side ?? 0) : 0;
      const v = side ? valley(g, 0.24, clamp(1 - (side + r * 1.3) / L.w, 0.4, 0.8)) : valley(g, wide ? 0.55 : 0.28, wide ? 0.8 : 0.72);
      return { ...fr, m: scene.m, x: v.x, y: v.y - r * (wide ? 0.8 : 1.02) - L.lift * Math.min(150, L.h * 0.16), r };
    };
    const draw = (c: Cur, all: boolean) => {
      const { scene } = L.q;
      const s: Scene = { ...scene, m: c.m };
      const f: Frame = { w: L.w, h: L.h, hz: c.hz, fg: c.fg };
      const sun: Sun = { x: c.x, y: c.y, r: c.r, moon: dark(((c.m % 1440) + 1440) % 1440) };
      const dim = scene.sky === 'rain' || scene.sky === 'grey' ? 0.6 : scene.sky === 'fog' ? 0.75 : 1;
      if (all) {
        const pal = palette(s);
        const g = geometry(s, f);
        L.geo = g;
        L.pal = pal;
        const a = ctx(skyC);
        a.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintSky(a, s, f, sun, pal);
        const b = ctx(landC);
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        b.clearRect(0, 0, L.w, L.h);
        paintLand(b, s, g, { sun, still: true, grow: L.grow }, pal);
        L.q.onPalette?.(pal);
      }
      const e = sunEl.current!;
      const q = L.pal!.sun;
      e.style.background = `linear-gradient(${css(q)}, ${css([q[0] - 0.045, q[1], q[2]])})`;
      e.style.width = e.style.height = `${c.r * 2}px`;
      e.style.transform = `translate(${c.x - c.r}px, ${c.y - c.r}px)`;
      e.style.opacity = String(dim);
    };
    const moving = (t: number) => {
      const c = L.cur;
      if (!c || !L.geo || !L.pal) return;
      const x = ctx(liveC);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, L.w, L.h);
      const s = { ...L.q.scene, m: c.m };
      const f = L.geo.f;
      // 물 위에서만 반짝인다
      x.save();
      const water = new Path2D();
      water.rect(0, c.hz * L.h, L.w, (c.fg + 0.03 - c.hz) * L.h);
      x.clip(water);
      const not = new Path2D();
      not.rect(-10, -10, L.w + 20, L.h + 20);
      not.addPath(L.geo.hill.path);
      x.clip(not, 'evenodd');
      const not2 = new Path2D();
      not2.rect(-10, -10, L.w + 20, L.h + 20);
      not2.addPath(L.geo.fore.path);
      x.clip(not2, 'evenodd');
      glints(x, s, L.geo, { x: c.x, y: c.y, r: c.r, moon: L.pal.moon }, L.pal, t);
      x.restore();
      weather(x, s, f, L.pal, t);
    };
    let lastLive = 0;
    const step = (ts: number) => {
      L.raf = 0;
      if (!L.w || !L.h) return;
      const dt = Math.min(64, ts - (L.last || ts));
      L.last = ts;
      const t = target();
      const sc = L.q.scene;
      const sig = [sc.seed, sc.sky, sc.terrain, sc.month, sc.things.length, sc.things.at(-1)?.k].join();
      const first = !L.cur;
      const c: Cur = L.cur ?? { ...t };
      const k = still?.matches || first ? 1 : 1 - Math.exp(-dt / 260);
      let busy = false;
      const before = { ...c };
      for (const key of ['hz', 'fg', 'm', 'x', 'y', 'r'] as const) {
        let goal = t[key];
        if (key === 'm') {
          // 가까운 쪽으로 돈다
          while (goal - c.m > 720) goal -= 1440;
          while (c.m - goal > 720) goal += 1440;
        }
        const d = goal - c[key];
        const eps = key === 'hz' || key === 'fg' ? 0.0004 : key === 'm' ? 0.4 : 0.15;
        if (Math.abs(d) < eps) c[key] = goal;
        else {
          c[key] += d * k;
          busy = true;
        }
      }
      if (L.grow < 1) {
        L.grow = Math.min(1, still?.matches ? 1 : L.grow + dt / 900);
        busy = true;
      }
      L.cur = c;
      const all = first || sig !== L.sig || L.grow < 1 || before.hz !== c.hz || before.fg !== c.fg || Math.abs((L.pal ? L.drawn : 1e9) - c.m) > 0.9 || (!busy && L.drawn !== c.m);
      if (all) L.drawn = c.m;
      L.sig = sig;
      draw(c, all);
      const alive = L.q.live && !document.hidden && !still?.matches;
      if (all || (alive && ts - lastLive > 50)) {
        lastLive = ts;
        moving(still?.matches ? 0 : ts / 1000);
      }
      if (busy || alive) L.raf = requestAnimationFrame(step);
      else L.last = 0;
    };
    L.kick = () => {
      if (!L.raf) L.raf = requestAnimationFrame(step);
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const vis = () => !document.hidden && L.kick();
    document.addEventListener('visibilitychange', vis);
    return () => {
      ro.disconnect();
      document.removeEventListener('visibilitychange', vis);
      cancelAnimationFrame(L.raf);
      L.raf = 0;
    };
  }, []);
  useEffect(() => live.current.kick());
  const wasGrow = useRef(q.growKey);
  if (wasGrow.current !== q.growKey) {
    wasGrow.current = q.growKey;
    live.current.grow = 0;
  }

  const drag = useRef<{ y: number; id: number; moved: boolean } | null>(null);
  const L = live.current;
  const lift = (v: number) => {
    L.lift = v;
    L.kick();
  };
  const down = (e: PE) => {
    drag.current = { y: e.clientY, id: e.pointerId, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: PE) => {
    const d = drag.current;
    if (!d) return;
    const v = clamp((d.y - e.clientY) / 110);
    if (v > 0.08) d.moved = true;
    lift(v);
  };
  const dragged = useRef(false);
  const upH = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const v = L.lift;
    lift(0);
    dragged.current = d.moved;
    if (d.moved && v > 0.55) q.sun?.onLift();
  };
  const grain = useMemo(() => `url(${grainTile().toDataURL()})`, []);
  return (
    <div className="stage" ref={box}>
      <canvas ref={skyC} role="img" aria-label={sayScene(q.scene)} />
      {q.sun ? (
        <button
          type="button"
          ref={sunEl as React.RefObject<HTMLButtonElement>}
          className="sun ready"
          aria-label={q.sun.label}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={upH}
          onPointerCancel={() => ((drag.current = null), lift(0))}
          onClick={() => {
            // 끌다 만 것은 누른 게 아니고, 끝까지 끈 것은 이미 시작했다
            if (!dragged.current) q.sun!.onLift();
            dragged.current = false;
          }}
        />
      ) : (
        <div ref={sunEl as React.RefObject<HTMLDivElement>} className="sun" />
      )}
      <canvas ref={landC} aria-hidden />
      <canvas ref={liveC} aria-hidden />
      <div className="grain" style={{ backgroundImage: grain }} />
    </div>
  );
}

/** 그림첩의 한 장 */
export function Picture({ scene, ratio = 1.25, hz = 0.56, fg = 0.82, className }: { scene: Scene; ratio?: number; hz?: number; fg?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(scene);
  useEffect(() => {
    const c = ref.current!;
    let done = false;
    const io = new IntersectionObserver((es) => {
      if (done || !es.some((e) => e.isIntersecting)) return;
      done = true;
      const w = c.clientWidth;
      const h = w * ratio;
      const d = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      const x = c.getContext('2d')!;
      x.setTransform(d, 0, 0, d, 0, 0);
      paintAll(x, scene, { w, h, hz, fg });
    }, { rootMargin: '120px' });
    io.observe(c);
    return () => io.disconnect();
  }, [key, ratio, hz, fg]);
  return <canvas ref={ref} role="img" aria-label={sayScene(scene)} className={className} style={{ width: '100%', aspectRatio: `1 / ${ratio}`, display: 'block' }} />;
}
