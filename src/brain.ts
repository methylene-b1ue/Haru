import type { Finding, LT, Profile, State } from '../shared/types.ts';
import { understand, type Item } from '../shared/capture.ts';
import { breakdown as rules, uid, type Broken } from '../shared/breakdown.ts';
import { civicFinding, civicSearch } from '../shared/civic.ts';
import { draft as tmpl, DRAFTS } from '../shared/stuck.ts';
import type { Found } from '../shared/prompts.ts';
import { api, get, join } from './store.ts';

/** 생각이 필요한 일. 서버의 AI → 데모의 AI → 내장 규칙 순으로 쓴다. 어느 쪽이든 앱은 똑같이 움직인다. */
export interface Img {
  type: 'image/jpeg';
  data: string;
}
export interface Answer {
  text: string;
  finds: Finding[];
  /** 직접 확인할 곳 */
  links: { title: string; url: string }[];
  by: 'ai' | 'rules';
}
export interface Mind {
  /** 사진을 읽을 수 있는가 */
  images: boolean;
  capture(text: string, imgs: Img[], me: Profile, now: LT): Promise<Item[]>;
  breakdown(title: string, x: { note?: string; why?: string; done?: string[] }, me: Profile, now: LT): Promise<Broken | null>;
  /** 웹을 찾아볼 수 없으면 null */
  research(q: string, me: Profile, now: LT): Promise<{ answer: string; findings: Found[] } | null>;
  draft(kind: string, about: string, me: Profile, now: LT): Promise<string>;
}
const server: Mind = {
  images: true,
  capture: async (text, images) => (await api<{ items: Item[] }>('/api/me/ai/capture', { text, images }, 'POST', 120_000)).items,
  breakdown: async (title, x) => (await api<{ broken: Broken | null }>('/api/me/ai/breakdown', { title, ...x }, 'POST', 90_000)).broken,
  research: (q) => api('/api/me/ai/research', { q }, 'POST', 300_000),
  draft: async (kind, about) => (await api<{ text: string }>('/api/me/ai/draft', { kind, about }, 'POST', 90_000)).text,
};
let demo: Mind | null = null;
export const useMind = (m: Mind | null): void => void (demo = m);
/** 지금 AI를 쓸 수 있는가 */
export const mind = (): Mind | null => demo ?? (get().ai && get().link !== 'lost' ? server : null);
async function ready(): Promise<Mind | null> {
  const m = mind();
  if (m === server && get().link === 'none') await join();
  return m;
}

export const quick = (text: string, now: LT): Item[] => understand(text, now);
export async function deep(text: string, imgs: Img[], s: State, now: LT): Promise<Item[]> {
  const m = await ready();
  if (!m) return understand(text, now);
  const xs = await m.capture(text, imgs, s.me, now);
  return xs.length || imgs.length ? xs : understand(text, now);
}
export async function cut(title: string, x: { note?: string; why?: string; done?: string[] }, s: State, now: LT): Promise<Broken> {
  try {
    const b = await (await ready())?.breakdown(title, x, s.me, now);
    if (b) return b;
  } catch {
    /* 내장 틀로 */
  }
  return rules(title);
}
const GOV = [
  { title: '정부24', url: 'https://www.gov.kr/search?srhQuery=' },
  { title: '복지로', url: 'https://www.bokjiro.go.kr/' },
  { title: '한국장학재단', url: 'https://www.kosaf.go.kr/' },
];
export const asFinding = (f: Found, now: LT): Finding => ({ ...f, k: 'find', id: uid('f'), u: Date.now(), state: 'new', at: now });
export async function research(q: string, s: State, now: LT): Promise<Answer> {
  const near = civicSearch(q, now).map((h): Finding => ({ ...civicFinding(h, now), id: 'c:' + h.key, u: Date.now() }));
  const m = await ready();
  if (m) {
    try {
      const r = await m.research(q, s.me, now);
      if (r) return { text: r.answer, finds: r.findings.map((f) => asFinding(f, now)), links: [], by: 'ai' };
    } catch (e) {
      if (!near.length) throw e;
      return { text: '웹은 지금 확인하지 못했어요. 대신 제가 챙기는 일정 중에 이런 게 있어요.', finds: near, links: [], by: 'rules' };
    }
  }
  return {
    text: near.length ? '제가 챙기는 일정 중에 이런 게 있어요.' : '이건 제가 직접 찾아볼 수 없어요. 아래에서 바로 확인할 수 있게 열어둘게요.',
    finds: near,
    links: near.length ? [] : GOV.map((g) => ({ title: g.title, url: g.url.endsWith('=') ? g.url + encodeURIComponent(q.replace(/(언제|까지|야|알아봐|줘|\?)/g, ' ').trim()) : g.url })),
    by: 'rules',
  };
}
export async function writeFor(kind: string, about: string, s: State, now: LT, easy = false): Promise<{ text: string; by: 'ai' | 'rules' }> {
  const m = await ready();
  if (m)
    try {
      return { text: await m.draft((DRAFTS.find((d) => d.k === kind)?.t ?? kind) + (kind === 'call' ? '' : easy ? ' (친한 사이, 반말로)' : ' (존댓말로)'), about, s.me, now), by: 'ai' };
    } catch {
      /* 틀로 */
    }
  return { text: tmpl(kind, about, s.me.name, easy), by: 'rules' };
}

/** 사진을 줄여서 보낸다 */
export async function shrinkImage(f: Blob): Promise<Img> {
  const b = await createImageBitmap(f);
  const k = Math.min(1, 1568 / Math.max(b.width, b.height));
  const c = document.createElement('canvas');
  c.width = Math.round(b.width * k);
  c.height = Math.round(b.height * k);
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
  return { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1] };
}

// ── 받아쓰기 ─────────────────────────────────────────────
interface Rec extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
}
const SR = (globalThis as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (globalThis as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
type Listen = (onText: (t: string) => void, onEnd: (err?: string) => void) => () => void;
let ears: Listen | null = null;
export const useEars = (f: Listen): void => void (ears = f);
export const canDictate = (): boolean => !!ears || (!__DEMO__ && !!SR);
export function dictate(onText: (t: string) => void, onEnd: (err?: string) => void): () => void {
  if (ears) return ears(onText, onEnd);
  const r = new SR!();
  r.lang = 'ko-KR';
  r.continuous = true;
  r.interimResults = true;
  let err: string | undefined;
  r.onresult = (e) => onText(Array.from(e.results, (x) => x[0].transcript.trim()).join('\n'));
  r.onerror = (e) => (err = e.error);
  r.onend = () => onEnd(err);
  r.start();
  return () => r.stop();
}
