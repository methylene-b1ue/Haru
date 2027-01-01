import type { Scene, Thing } from '../../shared/scene.ts';
import { css, lab, mix, tone, type Lab } from './color.ts';

/**
 * 하루 풍경. 일월오봉도(붉은 해, 흰 달, 다섯 봉우리, 물결, 소나무)의 구성을 겹친 종이처럼 다시 그린다.
 * 같은 씨앗은 언제나 같은 그림이 된다.
 */
export interface Frame {
  w: number;
  h: number;
  /** 물과 하늘이 만나는 높이 (0..1) */
  hz: number;
  /** 가장 앞 땅이 시작되는 높이 (0..1) */
  fg: number;
}
export interface Sun {
  x: number;
  y: number;
  r: number;
  moon: boolean;
}

// ── 난수와 결 ─────────────────────────────────────────────
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise(seed: number): (x: number) => number {
  const r = rng(seed);
  const v = Array.from({ length: 64 }, r);
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    return v[i & 63] * (1 - s) + v[(i + 1) & 63] * s;
  };
}
const fbm = (n: (x: number) => number, x: number, o = 4) => {
  let s = 0;
  let a = 0.5;
  let t = 0;
  for (let i = 0; i < o; i++) {
    s += n(x) * a;
    t += a;
    x = x * 2.03 + 17.1;
    a *= 0.48;
  }
  return s / t;
};
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ── 빛 ───────────────────────────────────────────────────
interface Light {
  m: number;
  sky: [string, string, string, string];
  far: string;
  near: string;
  fore: string;
  water: string;
  sun: string;
  glow: string;
  rim: string;
  night: number;
}
const LIGHTS: Light[] = [
  { m: 0, sky: ['#06151f', '#0a2632', '#123e48', '#22585c'], far: '#24565a', near: '#0c2f35', fore: '#071c22', water: '#123f4a', sun: '#f4ecd2', glow: '#9fc9bd', rim: '#5f9a92', night: 1 },
  { m: 285, sky: ['#0a2130', '#153f4c', '#3a6a6c', '#8d9a86'], far: '#3c6c6c', near: '#12393d', fore: '#0a2529', water: '#2a5a60', sun: '#f4ecd2', glow: '#c9d3b4', rim: '#7fae9f', night: 0.8 },
  { m: 385, sky: ['#2f6f80', '#7fb0ac', '#efcfa6', '#f9a77c'], far: '#8fae9f', near: '#1f5a55', fore: '#0f3835', water: '#8fb9b0', sun: '#ee4326', glow: '#ffd49a', rim: '#f6dca6', night: 0.1 },
  { m: 480, sky: ['#4f9eaa', '#9fd0c6', '#e2e9c9', '#fbd7a0'], far: '#86bdae', near: '#1f6a5f', fore: '#10433d', water: '#9fd0c4', sun: '#f04a2b', glow: '#fff0c2', rim: '#f2e6b2', night: 0 },
  { m: 720, sky: ['#3d98ad', '#86c6c6', '#c6e5d4', '#eef3d8'], far: '#79bbae', near: '#1f7264', fore: '#104a41', water: '#7cc3c0', sun: '#f2502f', glow: '#fffbe0', rim: '#e9ecb8', night: 0 },
  { m: 960, sky: ['#3f93a3', '#92c5b9', '#e6ddb0', '#fbc47e'], far: '#7fb3a0', near: '#1f6658', fore: '#103f38', water: '#9cc6b2', sun: '#ee4628', glow: '#ffe3a4', rim: '#f4dc9c', night: 0 },
  { m: 1095, sky: ['#1d4f67', '#5c8a8c', '#f0a76c', '#f4703f'], far: '#6f8a80', near: '#1a4a47', fore: '#0c2f2f', water: '#b98a67', sun: '#e8361f', glow: '#ffb467', rim: '#f7b778', night: 0.25 },
  { m: 1170, sky: ['#0c2a3f', '#244d5f', '#7c6a67', '#d9734c'], far: '#3f5f63', near: '#103639', fore: '#082326', water: '#4b6467', sun: '#f4ecd2', glow: '#e89a6a', rim: '#a9927c', night: 0.7 },
  { m: 1260, sky: ['#071927', '#0c2c3a', '#174a54', '#2f6a69'], far: '#2a5f62', near: '#0d3338', fore: '#071e24', water: '#164650', sun: '#f4ecd2', glow: '#9fc9bd', rim: '#6aa39a', night: 1 },
  { m: 1440, sky: ['#06151f', '#0a2632', '#123e48', '#22585c'], far: '#24565a', near: '#0c2f35', fore: '#071c22', water: '#123f4a', sun: '#f4ecd2', glow: '#9fc9bd', rim: '#5f9a92', night: 1 },
];
const L = LIGHTS.map((x) => ({ ...x, sky: x.sky.map(lab), far: lab(x.far), near: lab(x.near), fore: lab(x.fore), water: lab(x.water), sun: lab(x.sun), glow: lab(x.glow), rim: lab(x.rim) }));

export interface Palette {
  sky: Lab[];
  far: Lab;
  near: Lab;
  fore: Lab;
  water: Lab;
  sun: Lab;
  glow: Lab;
  rim: Lab;
  night: number;
  moon: boolean;
}
export function palette(s: Scene): Palette {
  const m = ((s.m % 1440) + 1440) % 1440;
  let i = 0;
  while (i < L.length - 2 && L[i + 1].m <= m) i++;
  const a = L[i];
  const b = L[i + 1];
  const t = (m - a.m) / (b.m - a.m);
  const x = (p: Lab, q: Lab) => mix(p, q, t);
  const p: Palette = {
    sky: a.sky.map((c, k) => x(c, b.sky[k])), far: x(a.far, b.far), near: x(a.near, b.near), fore: x(a.fore, b.fore), water: x(a.water, b.water), sun: m >= 340 && m < 1140 ? lab('#ee4326') : lab('#f6efd8'),
    glow: x(a.glow, b.glow), rim: x(a.rim, b.rim), night: a.night + (b.night - a.night) * t, moon: m < 340 || m >= 1140,
  };
  const day = 1 - p.night;
  const w = { clear: [1.06, 0], cloud: [1, 0], grey: [0.5, 0.015 * day], rain: [0.5, -0.05 * day], fog: [0.55, 0.03 * day] }[s.sky];
  if (s.sky === 'grey' || s.sky === 'rain' || s.sky === 'fog') {
    const pale = tone(mix(p.sky[2], p.sky[1], 0.5), 0.5, 0.02);
    p.sky = p.sky.map((c, k) => tone(mix(c, pale, 0.35 + k * 0.1), w[0], w[1]));
    p.glow = tone(p.glow, 0.6);
    p.rim = tone(mix(p.rim, p.far, 0.3), 0.6);
  }
  const ws = s.sky === 'clear' || s.sky === 'cloud' ? 1 : 0.72;
  p.far = tone(s.sky === 'fog' ? mix(p.far, p.sky[3], 0.45) : p.far, ws, w[1]);
  p.near = tone(p.near, ws);
  p.fore = tone(p.fore, Math.max(0.8, ws));
  p.water = tone(mix(p.water, p.sky[2], 0.2), ws, w[1]);
  if (snowy(s)) {
    const sn = mix(lab('#f4f7f4'), p.sky[1], 0.25 + p.night * 0.35);
    p.far = mix(p.far, sn, 0.62);
    p.near = mix(p.near, sn, 0.16);
    p.rim = sn;
  }
  return p;
}
export const snowy = (s: Scene): boolean => s.sky === 'rain' && (s.month === 12 || s.month <= 2);

/** 시각에 따른 해의 자리 */
export function sunAt(s: Scene, f: Frame): Sun {
  const m = ((s.m % 1440) + 1440) % 1440;
  const moon = m < 340 || m >= 1140;
  const t = moon ? ((m + 1440 - 1140) % 1440) / 640 : (m - 340) / 800;
  const r = Math.min(f.w * 0.115, f.h * 0.1) * (moon ? 0.72 : 1);
  return { x: (0.16 + 0.68 * t) * f.w, y: f.hz * f.h - Math.sin(Math.PI * clamp(0.06 + t * 0.88)) * (f.hz * f.h - r * 2.2) + r * 0.2, r, moon };
}

/** 해가 걸터앉을 골짜기: 먼 산이 가장 낮은 곳 */
export function valley(g: Geo, a = 0.3, b = 0.72): { x: number; y: number } {
  let best = a;
  for (let x = a; x <= b; x += 0.01) if (g.far.at(x) > g.far.at(best)) best = x;
  return { x: best * g.f.w, y: Math.min(g.far.at(best), g.mid.at(best), g.hill.at(best)) };
}

// ── 땅 ───────────────────────────────────────────────────
const N = 220;
interface Ridge {
  y: number[];
  path: Path2D;
  at: (x: number) => number;
}
function ridge(f: Frame, g: (x: number) => number): Ridge {
  const y: number[] = [];
  const path = new Path2D();
  path.moveTo(-4, f.h + 4);
  for (let i = 0; i <= N; i++) {
    const v = g(i / N) * f.h;
    y.push(v);
    path.lineTo((i / N) * (f.w + 8) - 4, v);
  }
  path.lineTo(f.w + 4, f.h + 4);
  path.closePath();
  return { y, path, at: (x) => y[Math.round(clamp(x) * N)] };
}
export interface Geo {
  f: Frame;
  far: Ridge;
  mid: Ridge;
  /** 가까운 언덕: 한쪽에서 물로 내려간다 */
  hill: Ridge;
  fore: Ridge;
  side: 1 | -1;
  u: number;
}
export function geometry(s: Scene, f: Frame): Geo {
  const r = rng(s.seed);
  const n1 = noise(s.seed ^ 0x51);
  const n2 = noise(s.seed ^ 0xa7);
  const n3 = noise(s.seed ^ 0x3c3);
  const n4 = noise(s.seed ^ 0x777);
  const side: 1 | -1 = r() < 0.5 ? 1 : -1;
  const ar = clamp(f.w / f.h, 0.4, 2.2);
  const sx = Math.max(0.75, ar * 1.25); // 넓은 화면에서는 봉우리가 늘어나지 않고 더 많아진다
  const up = Math.min(0.34 * f.hz + 0.06, 0.3) * clamp(1.5 - ar * 0.35, 0.75, 1.3);
  let farF: (x: number) => number;
  let midF: (x: number) => number;
  if (s.terrain === 'peaks') {
    const c = 0.5 + (r() - 0.5) * 0.1;
    const ps = [[c, 1, 0.13], [c - 0.2, 0.74, 0.1], [c + 0.21, 0.78, 0.1], [c - 0.39, 0.56, 0.11], [c + 0.4, 0.58, 0.11]].map(([x, h, w]) => [x + (r() - 0.5) * 0.03, h * (0.92 + r() * 0.16), w * (0.85 + r() * 0.25)]);
    farF = (x) => {
      let m = 0;
      for (const [px, h, w] of ps) m = Math.max(m, h * Math.exp(-Math.pow(Math.abs(x - px) / (w / Math.max(1, sx * 0.8)), 1.35)));
      return f.hz - up * 1.22 * (m * 0.92 + 0.08 * fbm(n1, x * 9 * sx, 3)) - 0.01;
    };
    midF = (x) => f.hz - up * 0.34 * fbm(n2, x * 4.2 * sx, 3) + 0.018;
  } else if (s.terrain === 'sea') {
    const is = [0, 1, 2].map((i) => [(i + 0.5) / 3 + (r() - 0.5) * 0.2, 0.25 + r() * 0.5, 0.05 + r() * 0.1]);
    farF = (x) => {
      let m = 0;
      for (const [px, h, w] of is) m = Math.max(m, h * Math.exp(-Math.pow(Math.abs(x - px) / w, 2)));
      return f.hz + 0.006 - up * 0.72 * Math.max(0, m - 0.06) * (0.86 + 0.28 * n1(x * 22));
    };
    midF = () => f.hz + 0.04;
  } else if (s.terrain === 'hills') {
    farF = (x) => f.hz - up * (0.25 + 0.6 * fbm(n1, x * 2.6 * sx, 3));
    midF = (x) => f.hz - up * (0.02 + 0.5 * fbm(n2, x * 2.1 * sx + 5, 2)) + 0.02;
  } else if (s.terrain === 'river') {
    const v = 0.35 + r() * 0.3;
    farF = (x) => f.hz - up * 1.05 * (0.18 + 0.82 * Math.pow(Math.min(1, Math.abs(x - v) * 2.1), 0.8)) * (0.62 + 0.5 * fbm(n1, x * 5.5 * sx, 4));
    midF = (x) => f.hz - up * 0.62 * Math.pow(Math.min(1, Math.abs(x - v) * 1.9), 1.1) * (0.5 + 0.6 * fbm(n2, x * 4 * sx, 3)) + 0.014;
  } else {
    farF = (x) => f.hz - up * (0.3 + 0.72 * fbm(n1, x * 3.4 * sx, 4));
    midF = (x) => f.hz - up * 0.5 * fbm(n2, x * 2.4 * sx, 2) + 0.02;
  }
  const gap = f.fg - f.hz;
  const reach = s.terrain === 'sea' ? 0.52 : s.terrain === 'fields' ? 0.95 : 0.7;
  const hillF = (x: number) => {
    const d = side > 0 ? 1 - x : x; // 언덕이 시작되는 쪽에서의 거리
    const k = clamp(1 - d / reach);
    const top = f.hz - gap * 0.02 - Math.min(0.055, gap * 0.34);
    return top + (1 - Math.pow(k, 0.62)) * (gap * 1.5 + 0.12) - 0.012 * (fbm(n3, x * 6 * sx, 3) - 0.5) * k;
  };
  const foreF = (x: number) => f.fg + 0.022 * (fbm(n4, x * 2.2 * sx, 2) - 0.5) * 2 + (side > 0 ? x : 1 - x) * 0.02;
  return { f, far: ridge(f, farF), mid: ridge(f, midF), hill: ridge(f, hillF), fore: ridge(f, foreF), side, u: Math.min(f.w / 390, f.h / 520) };
}

type Ctx = CanvasRenderingContext2D;
function shade(c: Ctx, top: number, bottom: number, stops: [number, string][]) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  for (const [p, s] of stops) g.addColorStop(clamp(p), s);
  return g;
}
/** 봉우리를 따라 안쪽으로 번지는 결 (청록산수의 준) */
function contour(c: Ctx, g: Geo, r: Ridge, color: Lab, n: number, gap: number, a: number) {
  c.save();
  c.clip(r.path);
  c.lineJoin = 'round';
  const base = Math.max(...r.y);
  for (let k = 0; k < n; k++) {
    c.beginPath();
    const q = 1 - k * 0.16;
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * (g.f.w + 8) - 4;
      const y = base - (base - r.y[i]) * q + k * gap;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.strokeStyle = css(color, a * (1 - k / n) ** 1.3);
    c.lineWidth = (k ? 0.9 : 2.2) * g.u;
    c.stroke();
  }
  c.restore();
}

// ── 하늘 ─────────────────────────────────────────────────
export function paintSky(c: Ctx, s: Scene, f: Frame, sun: Sun, p = palette(s)): void {
  const H = f.hz * f.h;
  c.fillStyle = shade(c, 0, H + 2, p.sky.map((x, i) => [[0, 0.42, 0.78, 1][i], css(x)]));
  c.fillRect(0, 0, f.w, f.h);
  const u = Math.min(f.w / 390, f.h / 520);
  const open = { clear: 1, cloud: 0.85, grey: 0.4, rain: 0.28, fog: 0.5 }[s.sky];
  if (p.night > 0.4 && open > 0.5) {
    const r = rng(s.seed ^ 0x99);
    for (let i = 0; i < 90; i++) {
      const x = r() * f.w;
      const y = Math.pow(r(), 1.4) * H * 0.9;
      const z = r();
      c.fillStyle = css(lab('#f6f1dc'), (p.night - 0.4) * 1.4 * (0.25 + z * 0.65) * (1 - y / H) * open);
      c.beginPath();
      c.arc(x, y, (0.5 + z * z * 1.1) * u, 0, 7);
      c.fill();
    }
  }
  // 해무리
  const R = sun.r * (sun.moon ? 7 : 8.5);
  const g = c.createRadialGradient(sun.x, sun.y, sun.r * 0.6, sun.x, sun.y, R);
  g.addColorStop(0, css(p.glow, 0.85 * open));
  g.addColorStop(0.25, css(p.glow, 0.36 * open));
  g.addColorStop(1, css(p.glow, 0));
  c.fillStyle = g;
  c.fillRect(0, 0, f.w, f.h);
  clouds(c, s, f, p, u);
}
/** 오봉도의 구름처럼 납작하게 겹친 구름 */
function clouds(c: Ctx, s: Scene, f: Frame, p: Palette, u: number) {
  const n = { clear: 2, cloud: 6, grey: 9, rain: 9, fog: 3 }[s.sky];
  const r = rng(s.seed ^ 0xc10d);
  const H = f.hz * f.h;
  const heavy = s.sky === 'grey' || s.sky === 'rain';
  for (let i = 0; i < n; i++) {
    const y = H * (heavy ? 0.06 + r() * 0.5 : 0.14 + r() * 0.5);
    const x = ((i + 0.2 + r() * 0.6) / n) * f.w * 1.2 - f.w * 0.1;
    const W = (70 + r() * 110) * u * (heavy ? 1.9 : 1) * clamp(f.w / 390, 1, 1.7);
    const t = (7 + r() * 5) * u * (heavy ? 1.5 : 1);
    const col = mix(mix(p.sky[3], lab('#ffffff'), 0.55 * (1 - p.night)), p.sky[1], heavy ? 0.45 : 0.1);
    c.fillStyle = css(col, (heavy ? 0.42 : 0.55) * (1 - p.night * 0.72));
    const bar = (bx: number, by: number, bw: number) => {
      c.beginPath();
      c.roundRect(bx - bw / 2, by - t / 2, bw, t, t / 2);
      c.fill();
    };
    bar(x, y, W);
    bar(x - W * (0.1 + r() * 0.1), y - t * 0.98, W * (0.45 + r() * 0.2));
    bar(x + W * (0.14 + r() * 0.12), y + t * 0.98, W * (0.5 + r() * 0.25));
  }
}
export function paintSun(c: Ctx, sun: Sun, p: Palette, dim = 1): void {
  c.save();
  c.globalAlpha = dim;
  const g = c.createLinearGradient(0, sun.y - sun.r, 0, sun.y + sun.r);
  g.addColorStop(0, css(tone(p.sun, 1, 0.03)));
  g.addColorStop(1, css(tone(p.sun, 1, sun.moon ? -0.06 : -0.045)));
  c.fillStyle = g;
  c.beginPath();
  c.arc(sun.x, sun.y, sun.r, 0, 7);
  c.fill();
  c.restore();
}

// ── 땅과 물 ──────────────────────────────────────────────
export interface LandOpts {
  sun?: Sun;
  /** 마지막 사물이 나타나는 정도 0..1 */
  grow?: number;
  /** 비, 눈, 물비늘을 그리지 않는다 (움직이는 층이 따로 있을 때) */
  still?: boolean;
}
export function paintLand(c: Ctx, s: Scene, g: Geo, o: LandOpts = {}, p = palette(s)): void {
  const { f, u } = g;
  const H = f.hz * f.h;
  const F = f.fg * f.h;
  const mistC = mix(p.sky[3], p.sky[2], 0.35);
  const fog = { clear: 0.35, cloud: 0.5, grey: 0.6, rain: 0.72, fog: 1 }[s.sky];
  const r = rng(s.seed ^ 0x1a2b);
  const snow = snowy(s);

  // 먼 산
  const top = Math.min(...g.far.y);
  c.fillStyle = shade(c, top, H + 4, [[0, css(mix(p.far, p.near, 0.3))], [0.45, css(mix(p.far, mistC, 0.12))], [1, css(mix(p.far, mistC, 0.55 + fog * 0.35))]]);
  c.fill(g.far.path);
  contour(c, g, g.far, p.rim, s.terrain === 'peaks' ? 6 : 3, 5 * u, s.terrain === 'sea' ? 0.3 : 0.5);
  if (s.terrain === 'peaks') {
    // 폭포 두 줄기
    c.save();
    c.clip(g.far.path);
    for (const k of [0.41 + r() * 0.03, 0.62 + r() * 0.03]) {
      const x = k * f.w;
      const y0 = g.far.at(k) + 16 * u;
      const w = (2.4 + r() * 1.2) * u;
      c.fillStyle = shade(c, y0, H, [[0, css(mix(p.rim, lab('#ffffff'), 0.6 * (1 - p.night)), 0.95)], [1, css(mix(p.rim, lab('#ffffff'), 0.6 * (1 - p.night)), 0.35)]]);
      c.beginPath();
      c.roundRect(x - w / 2, y0, w, Math.max(0, H - y0 + 8), w / 2);
      c.fill();
    }
    c.restore();
  }
  mist(c, f, H - 6 * u, 34 * u, mistC, 0.28 + fog * 0.5);

  // 물
  const wg = shade(c, H, F + 20, [[0, css(mix(p.water, p.sky[3], 0.45))], [0.5, css(p.water)], [1, css(mix(p.water, p.near, 0.45))]]);
  c.fillStyle = wg;
  c.fillRect(0, H, f.w, f.h - H);
  if (o.sun && !o.still) glints(c, s, g, o.sun, p);
  ripples(c, s, g, p);

  // 가운데 산
  if (s.terrain !== 'sea') {
    c.save();
    const mt = Math.min(...g.mid.y);
    const shore = new Path2D();
    shore.rect(-4, 0, f.w + 8, H + 9 * u);
    c.clip(shore);
    treeline(c, s, g, g.mid, mix(p.near, p.far, 0.52), 3.2 * u, 0.9, s.seed ^ 0x77);
    c.fillStyle = shade(c, mt, H + 10 * u, [[0, css(mix(p.near, p.far, 0.48))], [1, css(mix(mix(p.near, p.far, 0.6), mistC, 0.3 + fog * 0.35))]]);
    c.fill(g.mid.path);
    contour(c, g, g.mid, p.rim, 2, 5 * u, 0.28);
    c.restore();
    mist(c, f, H + 4 * u, 20 * u, mistC, 0.12 + fog * 0.42);
  }
  if (s.sky === 'fog') banks(c, s, f, mix(mistC, p.sky[1], p.night * 0.4), u, H - 78 * u, H + 16 * u, 7, 0.5);

  const put = layout(s, g, o.sun);
  const grow = (i: number) => (i === s.things.length - 1 ? (o.grow ?? 1) : 1);
  for (const q of put) if (q.z === 'air' || q.z === 'water') drawThing(c, s, g, p, q, grow(q.i));

  // 가까운 언덕
  const hn = mix(p.near, p.fore, 0.15);
  treeline(c, s, g, g.hill, hn, 5 * u, 0.55, s.seed ^ 0x88);
  const ht = Math.min(...g.hill.y);
  c.save();
  c.shadowColor = css(p.fore, 0.35);
  c.shadowBlur = 18 * u;
  c.shadowOffsetY = -3 * u;
  c.fillStyle = shade(c, ht, F + 30 * u, [[0, css(mix(hn, p.rim, 0.12))], [0.5, css(hn)], [1, css(mix(hn, p.fore, 0.55))]]);
  c.fill(g.hill.path);
  c.restore();
  if (s.sky === 'fog') mist(c, f, H + 46 * u, 62 * u, mix(mistC, p.sky[1], p.night * 0.4), 0.42);
  contour(c, g, g.hill, p.rim, s.terrain === 'fields' ? 9 : 2, s.terrain === 'fields' ? 9 * u : 6 * u, s.terrain === 'fields' ? 0.5 : 0.28);
  for (const q of put) if (q.z === 'hill') drawThing(c, s, g, p, q, grow(q.i));

  // 앞 땅
  c.save();
  c.shadowColor = css(tone(p.fore, 1, -0.08), 0.5);
  c.shadowBlur = 26 * u;
  c.shadowOffsetY = -5 * u;
  c.fillStyle = shade(c, F, Math.min(f.h, F + f.h * 0.5), [[0, css(mix(p.fore, p.near, 0.28))], [0.28, css(p.fore)], [1, css(tone(p.fore, 1, -0.035))]]);
  c.fill(g.fore.path);
  c.restore();
  contour(c, g, g.fore, p.rim, 1, 0, 0.35);
  grass(c, s, g, p, snow);
  for (const q of put) if (q.z === 'fore') drawThing(c, s, g, p, q, grow(q.i));
  if (!o.still) weather(c, s, f, p, 0);
}
function mist(c: Ctx, f: Frame, y: number, half: number, col: Lab, a: number) {
  const g = c.createLinearGradient(0, y - half, 0, y + half);
  g.addColorStop(0, css(col, 0));
  g.addColorStop(0.5, css(col, a));
  g.addColorStop(1, css(col, 0));
  c.fillStyle = g;
  c.fillRect(0, y - half, f.w, half * 2);
}
/** 가로로 길게 누운 안개 */
function banks(c: Ctx, s: Scene, f: Frame, col: Lab, u: number, y0: number, y1: number, n: number, a: number) {
  const r = rng(s.seed ^ 0xf06 ^ n);
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
    const W = f.w * (0.6 + r() * 0.7);
    const x = f.w * (r() * 1.1 - 0.05);
    const t = (20 + r() * 16) * u;
    const g = c.createLinearGradient(x - W / 2, 0, x + W / 2, 0);
    g.addColorStop(0, css(col, 0));
    g.addColorStop(0.25, css(col, a));
    g.addColorStop(0.75, css(col, a));
    g.addColorStop(1, css(col, 0));
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(x - W / 2, y - t / 2, W, t, t / 2);
    c.fill();
  }
  mist(c, f, (y0 + y1) / 2, (y1 - y0) * 0.8, col, a * 1.3);
}
/** 물에 비친 해: 납작한 조각들 */
export function glints(c: Ctx, s: Scene, g: Geo, sun: Sun, p: Palette, time = 0): void {
  const { f, u } = g;
  const r = rng(s.seed ^ 0x6117);
  const H = f.hz * f.h;
  const F = (f.fg + 0.02) * f.h;
  const open = { clear: 1, cloud: 0.9, grey: 0.35, rain: 0.25, fog: 0.4 }[s.sky];
  const low = clamp(1 - (H - sun.y) / (H * 0.9), 0.25, 1);
  for (let y = H + 3 * u, i = 0; y < F; y += (3.6 + i * 0.5) * u, i++) {
    const t = (y - H) / (F - H);
    const ph = r() * 6.28;
    const w = sun.r * (0.7 + r() * 1.5) * (0.8 + t * 0.5) * (1 + 0.22 * Math.sin(time * 1.3 + ph));
    c.fillStyle = css(mix(p.sun, p.glow, 0.35 + r() * 0.4), (0.78 - t * 0.5) * open * low * (sun.moon ? 0.8 : 1));
    const x = sun.x + (r() - 0.5) * 26 * u * (0.4 + t) + Math.sin(time * 0.7 + ph * 2) * 3 * u;
    c.beginPath();
    c.roundRect(x - w / 2, y, w, (1.5 + t * 1.6) * u, 2 * u);
    c.fill();
  }
}
function ripples(c: Ctx, s: Scene, g: Geo, p: Palette) {
  const { f, u } = g;
  const r = rng(s.seed ^ 0x4a4a);
  const H = f.hz * f.h;
  const F = (f.fg + 0.03) * f.h;
  c.strokeStyle = css(mix(p.rim, p.sky[3], 0.4), 0.45 - p.night * 0.2);
  c.lineCap = 'round';
  const n = Math.round(((F - H) / (7 * u)) * (f.w / 120));
  for (let i = 0; i < n; i++) {
    const t = Math.pow(r(), 0.8);
    const y = H + 6 * u + t * (F - H);
    const x = r() * f.w;
    const w = (6 + 20 * t) * u;
    c.lineWidth = (0.7 + t * 0.8) * u;
    c.beginPath();
    c.moveTo(x - w, y);
    c.quadraticCurveTo(x - w / 2, y - 2.2 * u * t, x, y);
    c.quadraticCurveTo(x + w / 2, y + 2.2 * u * t, x + w, y);
    c.stroke();
  }
}
const LEAF: Record<string, string[]> = { spring: ['#f6b7b2', '#f8d2c6', '#9cc48a'], summer: ['#2f8a68', '#3f9a70'], autumn: ['#e2612c', '#eda02f', '#c9402a'], winter: ['#6f8f86'] };
const season = (m: number) => (m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter');
function treeline(c: Ctx, s: Scene, g: Geo, rd: Ridge, base: Lab, size: number, dens: number, seed: number) {
  const r = rng(seed);
  const col = LEAF[season(s.month)].map(lab);
  const k = season(s.month) === 'winter' ? 0.5 : 1;
  for (let x = 0; x < g.f.w; x += size * (1.2 + r() * 2.2) / dens) {
    if (r() > dens * k) continue;
    const y = rd.at(x / g.f.w);
    if (y > g.f.fg * g.f.h + 10) continue;
    const q = size * (0.6 + r() * 0.9);
    c.fillStyle = css(mix(base, col[Math.floor(r() * col.length)], r() < 0.4 ? 0.5 : 0.16));
    c.beginPath();
    c.ellipse(x, y - q * 0.35, q, q * (0.8 + r() * 0.4), 0, 0, 7);
    c.fill();
  }
}
function grass(c: Ctx, s: Scene, g: Geo, p: Palette, snow: boolean) {
  const { f, u } = g;
  const r = rng(s.seed ^ 0x9a55);
  c.lineCap = 'round';
  for (let x = 0; x < f.w; x += (3 + r() * 9) * u) {
    const y = g.fore.at(x / f.w);
    const h = (4 + r() * 11) * u * (snow ? 0.6 : 1);
    c.strokeStyle = css(mix(p.fore, p.near, 0.25 + r() * 0.3));
    c.lineWidth = (0.9 + r() * 0.8) * u;
    c.beginPath();
    c.moveTo(x, y + 2 * u);
    c.quadraticCurveTo(x + (r() - 0.4) * 2 * u, y - h * 0.6, x + (r() - 0.35) * 8 * u, y - h);
    c.stroke();
  }
}

// ── 날씨 (t: 초) ─────────────────────────────────────────
export function weather(c: Ctx, s: Scene, f: Frame, p: Palette, t: number): void {
  if (s.sky !== 'rain') return;
  const r = rng(s.seed ^ 0x3a11);
  const u = Math.min(f.w / 390, f.h / 520);
  const end = f.fg * f.h + 24 * u;
  if (snowy(s)) {
    for (let i = 0; i < 90; i++) {
      const z = 0.4 + r() * 0.9;
      const x = (r() * f.w + Math.sin(t * 0.6 + i) * 10 * u + t * 6 * u * z) % f.w;
      const y = (r() * end + t * 26 * u * z) % end;
      c.fillStyle = css(lab('#ffffff'), 0.5 + z * 0.35);
      c.beginPath();
      c.arc(x, y, z * 1.7 * u, 0, 7);
      c.fill();
    }
    return;
  }
  c.strokeStyle = css(mix(p.rim, lab('#ffffff'), 0.5), 0.34);
  c.lineWidth = 1 * u;
  c.lineCap = 'round';
  c.beginPath();
  for (let i = 0; i < 80; i++) {
    const z = 0.5 + r() * 0.8;
    const len = 16 * u * z;
    const y = (r() * end + t * 420 * u * z) % end;
    const x = (r() * (f.w + 60) - y * 0.12 + f.w) % f.w;
    c.moveTo(x, y);
    c.lineTo(x - len * 0.12, y + len);
  }
  c.stroke();
}

// ── 사물 ─────────────────────────────────────────────────
interface Put {
  i: number;
  k: Thing;
  z: 'air' | 'water' | 'hill' | 'fore';
  x: number;
  y: number;
  q: number;
  r: number;
}
const ZONE: Record<Thing, Put['z']> = { house: 'hill', pine: 'hill', persimmon: 'hill', pair: 'hill', boat: 'water', lantern: 'air', bird: 'air', kite: 'air', stones: 'fore', flower: 'fore', fire: 'fore' };
function layout(s: Scene, g: Geo, sun?: Sun): Put[] {
  const { f, u } = g;
  const H = f.hz * f.h;
  const out: Put[] = [];
  const used: Record<string, number> = {};
  const r = rng(s.seed ^ 0x7e7e);
  const off = r();
  // 몇 개 없을 때는 크게, 늘어날수록 제 크기로
  const big = 1 + 0.5 * clamp((11 - s.things.length) / 9);
  s.things.slice(-40).forEach((t, j0, all) => {
    const i = s.things.length - all.length + j0;
    const z = ZONE[t.k];
    const j = (used[z] = (used[z] ?? 0) + 1) - 1;
    // 황금비로 흩어야 몇 개든 고르게 놓인다
    const h = (off + j * 0.618034) % 1;
    const v = ((j * 0.381966 + off * 3) % 1 + 1) % 1;
    const q = t.small ? 0.72 : 1;
    let x: number;
    let y: number;
    if (z === 'hill') {
      const d = 0.07 + h * (s.terrain === 'sea' ? 0.3 : 0.46);
      x = g.side > 0 ? 1 - d : d;
      y = g.hill.at(x) + (3 + v * 10) * u;
    } else if (z === 'water') {
      const d = 0.06 + h * 0.56;
      x = g.side > 0 ? d : 1 - d;
      y = H + (0.16 + v * 0.5) * (f.fg - f.hz) * f.h;
    } else if (z === 'fore') {
      x = 0.06 + h * 0.88;
      y = g.fore.at(x) + (2 + v * 8) * u;
    } else {
      x = 0.08 + h * 0.84;
      y = H * (t.k === 'lantern' ? 0.34 + v * 0.46 : t.k === 'kite' ? 0.2 + v * 0.3 : 0.16 + v * 0.42);
    }
    if (z === 'air' && sun && Math.hypot(x * f.w - sun.x, y - sun.y) < sun.r + 26 * u) {
      // 해를 가리지 않게 비켜 준다
      x += ((sun.x < f.w / 2 ? 1 : -1) * (sun.r * 2 + 44 * u)) / f.w;
      x = clamp(x, 0.06, 0.94);
    }
    if (z === 'air') for (let k = 0; k < 8 && out.some((q) => q.z === 'air' && Math.hypot(q.x - x * f.w, q.y - y) < 42 * u); k++) {
      x = 0.08 + ((x - 0.08 + 0.23) % 0.84);
      if (sun && Math.hypot(x * f.w - sun.x, y - sun.y) < sun.r + 20 * u) x = 0.08 + ((x - 0.08 + 0.31) % 0.84);
    }
    const persp = z === 'water' ? 0.62 + ((y - H) / ((f.fg - f.hz) * f.h)) * 0.8 : z === 'air' ? 0.8 + v * 0.5 : 1;
    out.push({ i, k: t.k, z, x: x * f.w, y, q: q * persp * u * big, r: (h * 7 + v) % 1 });
  });
  return out.sort((a, b) => a.y - b.y);
}
function drawThing(c: Ctx, s: Scene, g: Geo, p: Palette, t: Put, grow: number) {
  if (grow <= 0) return;
  c.save();
  c.translate(t.x, t.y);
  const e = grow >= 1 ? 1 : 1 - Math.pow(1 - grow, 3);
  c.scale(t.q * e, t.q * e);
  c.globalAlpha = Math.min(1, grow * 2);
  const n = p.night;
  const dark = mix(p.fore, p.near, 0.25);
  const lit = (x: string, k = 0.55) => css(mix(lab(x), p.near, n * k));
  const glow = (x: number, y: number, rad: number, col: string, a: number) => {
    const q = c.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, css(lab(col), a));
    q.addColorStop(1, css(lab(col), 0));
    c.fillStyle = q;
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  const poly = (...xs: number[]) => {
    c.beginPath();
    for (let i = 0; i < xs.length; i += 2) i ? c.lineTo(xs[i], xs[i + 1]) : c.moveTo(xs[i], xs[i + 1]);
    c.closePath();
    c.fill();
  };
  const dot = (x: number, y: number, a: number, b = a) => {
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, 7);
    c.fill();
  };
  const snow = snowy(s);
  const dusk = Math.max(n, s.m > 1040 || s.m < 400 ? 0.5 : 0, s.sky === 'rain' || s.sky === 'grey' ? 0.4 : 0);
  switch (t.k) {
    case 'house': {
      if (dusk > 0.1) glow(0, -9, 46, '#ffc766', 0.5 * dusk);
      c.fillStyle = lit('#f4ead2');
      c.fillRect(-15, -15, 30, 15);
      c.fillStyle = css(mix(lab('#7a4a33'), p.near, 0.2 + n * 0.3));
      for (const x of [-15, -5.6, 3.8, 13]) c.fillRect(x, -15, 2, 15);
      c.fillStyle = css(mix(lab('#ffe2a0'), lab('#ffb648'), dusk));
      c.fillRect(-12.2, -11.5, 6, 8.5);
      c.fillRect(6.4, -11.5, 6, 8.5);
      c.fillStyle = snow ? css(mix(lab('#f4f7f4'), p.sky[1], n * 0.4)) : css(mix(lab('#28464a'), p.fore, 0.3 + n * 0.4));
      // 처마가 살짝 들린 기와지붕
      c.beginPath();
      c.moveTo(-24, -15);
      c.quadraticCurveTo(-16, -17.5, -12, -26);
      c.lineTo(12, -26);
      c.quadraticCurveTo(16, -17.5, 24, -15);
      c.quadraticCurveTo(0, -12.6, -24, -15);
      c.fill();
      c.fillRect(-13, -27.6, 26, 2.4);
      break;
    }
    case 'pine': {
      const k = t.r < 0.5 ? 1 : -1;
      c.scale(k, 1);
      c.strokeStyle = css(mix(lab('#a34c34'), p.fore, 0.25 + n * 0.45));
      c.lineCap = 'round';
      c.lineWidth = 3.4;
      c.beginPath();
      c.moveTo(0, 2);
      c.bezierCurveTo(-5, -12, 7, -20, 1, -40);
      c.stroke();
      c.lineWidth = 1.9;
      c.beginPath();
      c.moveTo(0.5, -18);
      c.quadraticCurveTo(8, -22, 14, -24);
      c.moveTo(2.5, -26);
      c.quadraticCurveTo(-6, -30, -13, -31);
      c.stroke();
      const leaf = mix(lab('#1d6a50'), p.fore, 0.18 + n * 0.5);
      const pad = (x: number, y: number, w: number) => {
        c.fillStyle = css(leaf);
        dot(x - w * 0.42, y, w * 0.5, w * 0.24);
        dot(x + w * 0.42, y, w * 0.5, w * 0.24);
        dot(x, y - w * 0.16, w * 0.62, w * 0.3);
        c.fillStyle = snow ? css(lab('#f4f7f4'), 0.9) : css(mix(leaf, p.rim, 0.4), 0.7);
        dot(x, y - w * 0.3, w * 0.46, w * (snow ? 0.13 : 0.07));
      };
      pad(15, -24, 15);
      pad(-14, -32, 15);
      pad(2, -43, 20);
      break;
    }
    case 'persimmon': {
      c.strokeStyle = css(mix(lab('#4b3a30'), p.fore, 0.3 + n * 0.4));
      c.lineCap = 'round';
      const br: [number, number, number, number, number][] = [[0, 2, 0, -18, 3.2], [0, -14, -11, -28, 1.8], [0, -16, 10, -30, 1.8], [0, -18, 1, -36, 1.8], [-6, -22, -17, -24, 1.2], [6, -24, 17, -25, 1.2]];
      for (const [a, b, x, y, w] of br) {
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(a, b);
        c.lineTo(x, y);
        c.stroke();
      }
      c.fillStyle = lit('#f0752a', 0.35);
      for (const [x, y] of [[-11, -25], [-17, -21], [-4, -31], [2, -33], [10, -26], [17, -21], [6, -20], [-7, -17], [12, -33]]) dot(x, y, 2.7, 2.5);
      break;
    }
    case 'boat': {
      c.fillStyle = css(mix(p.glow, p.water, 0.3), 0.35);
      dot(0, 3.5, 20, 1.6);
      c.fillStyle = css(mix(lab('#4a3026'), p.fore, 0.15 + n * 0.3));
      c.beginPath();
      c.moveTo(-17, -4);
      c.quadraticCurveTo(0, -1, 17, -5);
      c.quadraticCurveTo(11, 4, 3, 3.6);
      c.lineTo(-9, 3.6);
      c.quadraticCurveTo(-14, 2, -17, -4);
      c.fill();
      c.fillRect(-0.8, -35, 1.7, 33);
      c.fillStyle = lit('#f6ecd0', 0.35);
      c.beginPath();
      c.moveTo(1, -34);
      c.quadraticCurveTo(15, -28, 14, -7);
      c.lineTo(1, -6);
      c.fill();
      c.fillStyle = lit('#ee5a34', 0.3);
      c.beginPath();
      c.moveTo(-1.5, -30);
      c.quadraticCurveTo(-11, -20, -11, -7);
      c.lineTo(-1.5, -6.5);
      c.fill();
      break;
    }
    case 'lantern': {
      glow(0, -7, 26 + 14 * n, '#ffb347', 0.28 + 0.4 * n);
      const q = c.createLinearGradient(0, -16, 0, 2);
      q.addColorStop(0, lit('#f6a13c', 0.1));
      q.addColorStop(1, '#ffe9ad');
      c.fillStyle = q;
      c.beginPath();
      c.moveTo(-5.4, 0);
      c.quadraticCurveTo(-9.5, -9, -6.5, -14.5);
      c.quadraticCurveTo(0, -18.5, 6.5, -14.5);
      c.quadraticCurveTo(9.5, -9, 5.4, 0);
      c.closePath();
      c.fill();
      c.fillStyle = css(mix(lab('#a8451f'), p.near, 0.15));
      c.fillRect(-5.4, -0.6, 10.8, 1.5);
      break;
    }
    case 'bird': {
      // 학 한 마리
      c.scale(t.r < 0.5 ? 0.85 : -0.85, 0.85);
      c.rotate(-0.12);
      const white = lit('#fffdf2', 0.3);
      c.strokeStyle = white;
      c.fillStyle = white;
      c.lineCap = 'round';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-5, 0);
      c.quadraticCurveTo(-12, 1.5, -17, 0.5);
      c.stroke();
      dot(0, 0, 6.5, 2.2);
      c.beginPath();
      c.moveTo(5, -0.5);
      c.quadraticCurveTo(10, -3, 15, -2);
      c.stroke();
      poly(-2, -1, 3, -1.2, -3, -15, -9, -17);
      poly(0, 0.5, 4, 0, 6, 11, 1, 13);
      c.fillStyle = css(mix(p.fore, lab('#122'.padEnd(7, '2')), 0.3));
      poly(-3, -15, -9, -17, -7.4, -11.5, -3.6, -10.5);
      poly(6, 11, 1, 13, 1, 9, 5, 7.6);
      c.fillStyle = '#e5452a';
      dot(14.6, -2.8, 1, 0.8);
      break;
    }
    case 'kite': {
      const gy = (g.hill.at(clamp(t.x / g.f.w + g.side * 0.12)) - t.y) / t.q;
      c.strokeStyle = css(mix(p.rim, p.near, 0.25), 0.75);
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(0, 6);
      c.quadraticCurveTo(g.side * 10, gy * 0.6, (g.side * 0.12 * g.f.w) / t.q, Math.max(20, gy));
      c.stroke();
      c.rotate((t.r - 0.5) * 0.5);
      c.fillStyle = lit('#fdf6e0', 0.25);
      c.fillRect(-9, -12, 18, 23);
      c.fillStyle = lit(['#1f6f8c', '#e8452a', '#e9a62b'][Math.floor(t.r * 3)], 0.25);
      c.fillRect(-9, -12, 18, 6.5);
      c.fillStyle = lit('#e8452a', 0.25);
      c.fillRect(-9, 4.5, 9, 6.5);
      c.fillStyle = lit('#1f6f8c', 0.25);
      c.fillRect(0, 4.5, 9, 6.5);
      c.fillStyle = css(p.sky[1]);
      dot(0, -0.5, 3.6);
      break;
    }
    case 'stones': {
      const cs = ['#8ea39b', '#74908a', '#a6b3a6', '#86998f', '#b9c0ae'];
      const ws = [13, 10.5, 9, 6.4, 4];
      let y = 2;
      ws.forEach((w, i) => {
        const h = w * 0.42;
        c.fillStyle = css(mix(lab(cs[(i + Math.floor(t.r * 5)) % 5]), p.fore, 0.16 + n * 0.45));
        y -= h;
        dot(((t.r * 7 * (i + 1)) % 1 - 0.5) * 3, y, w, h);
        c.fillStyle = css(mix(p.rim, lab('#ffffff'), 0.3), 0.25);
        dot(((t.r * 7 * (i + 1)) % 1 - 0.5) * 3 - w * 0.15, y - h * 0.45, w * 0.6, h * 0.25);
        y -= h * 0.62;
      });
      break;
    }
    case 'flower': {
      const cs = { spring: ['#f59bb0', '#ffd34f'], summer: ['#ff8f5a', '#ffe27a'], autumn: ['#e58ab8', '#fff0cf'], winter: ['#e8344a', '#ffd34f'] }[season(s.month)];
      const r = rng(Math.floor(t.r * 1e6));
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 6 + r() * 3;
        const h = 10 + r() * 13;
        c.strokeStyle = css(mix(p.near, lab('#6fb07c'), 0.45 * (1 - n)));
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(x, 3);
        c.quadraticCurveTo(x + 2, -h * 0.5, x + r() * 4 - 2, -h);
        c.stroke();
        c.fillStyle = lit(cs[0], 0.3);
        for (let k = 0; k < 5; k++) dot(x + Math.cos(k * 1.257) * 2.5, -h + Math.sin(k * 1.257) * 2.5, 2.1);
        c.fillStyle = lit(cs[1], 0.2);
        dot(x, -h, 1.5);
      }
      break;
    }
    case 'fire': {
      glow(0, -5, 40, '#ff9a3c', 0.3 + 0.3 * Math.max(n, 0.3));
      c.strokeStyle = css(mix(lab('#5a3a2a'), p.fore, 0.2));
      c.lineWidth = 2.6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-7, 1);
      c.lineTo(6, -2.5);
      c.moveTo(7, 1);
      c.lineTo(-6, -2.5);
      c.stroke();
      for (const [col, k] of [['#f0522b', 1], ['#ffa83d', 0.68], ['#ffeaa6', 0.36]] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, -17 * k - 1);
        c.bezierCurveTo(6 * k, -10 * k, 8 * k, -4, 0, -1);
        c.bezierCurveTo(-8 * k, -4, -5 * k, -10 * k, 0, -17 * k - 1);
        c.fill();
      }
      break;
    }
    case 'pair': {
      c.fillStyle = css(tone(dark, 1, -0.03));
      for (const x of [-5, 5]) {
        dot(x, -11, 2.7);
        c.beginPath();
        c.moveTo(x - 4, 1);
        c.quadraticCurveTo(x - 4, -8.5, x, -8.5);
        c.quadraticCurveTo(x + 4, -8.5, x + 4, 1);
        c.fill();
      }
    }
  }
  c.restore();
}

// ── 한 장으로 ────────────────────────────────────────────
export function paintAll(c: Ctx, s: Scene, f: Frame, o: LandOpts & { sun?: Sun } = {}): void {
  const p = palette(s);
  const sun = o.sun ?? sunAt(s, f);
  paintSky(c, s, f, sun, p);
  paintSun(c, sun, p, s.sky === 'rain' || s.sky === 'grey' ? 0.55 : s.sky === 'fog' ? 0.7 : 1);
  paintLand(c, s, geometry(s, f), { ...o, sun }, p);
  grain(c, f);
}
let tile: HTMLCanvasElement | null = null;
/** 종이 결 */
export function grainTile(): HTMLCanvasElement {
  if (tile) return tile;
  tile = document.createElement('canvas');
  tile.width = tile.height = 160;
  const c = tile.getContext('2d')!;
  const d = c.createImageData(160, 160);
  const r = rng(7);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = r() < 0.5 ? 0 : 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = r() * 15;
  }
  c.putImageData(d, 0, 0);
  return tile;
}
function grain(c: Ctx, f: Frame) {
  c.save();
  const t = c.getTransform();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = c.createPattern(grainTile(), 'repeat')!;
  c.fillRect(0, 0, f.w * t.a, f.h * t.d);
  c.restore();
}
