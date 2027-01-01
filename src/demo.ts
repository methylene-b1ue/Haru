import type { Cat, DayLog, Entity, Ev, LT, Profile, Sky } from '../shared/types.ts';
import * as A from '../shared/act.ts';
import { makeTask, understand } from '../shared/capture.ts';
import { cleanAnswer, cleanBroken, cleanFindings, cleanItems, context, P, SHAPE, SYSTEM } from '../shared/prompts.ts';
import { addDays, at, lifeDay, minOfDay } from '../shared/time.ts';
import { useEars, useMind, type Img, type Mind } from './brain.ts';
import { act, ApiError, now, set } from './store.ts';
import { useSaver } from './ui.tsx';

/** 설치 없이 눌러보는 체험판. 서버 대신, 보고 있는 사람의 Claude를 빌려 쓴다 (허락은 claude.ai가 묻는다). */
interface Sample {
  (input: string, o?: object): Promise<{ text: string }>;
  json(input: string, o?: object): Promise<unknown>;
  limits(): Promise<{ images?: object; webSearch?: object }>;
}
interface Ears {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(f: (e: { text: string }) => void): void;
  onFinal(f: (e: { text: string }) => void): void;
  onState(f: (e: { state: string; reason?: string }) => void): void;
}
interface Downloads {
  save(f: { filename: string; data: Blob }): Promise<unknown>;
}
const use = <T,>(k: string): Promise<T | null> => (window as { claude?: { use(k: string): Promise<unknown> } }).claude?.use(k).then((x) => (x as T) ?? null, () => null) ?? Promise.resolve(null);

const SAY: Record<string, string> = {
  rate_limited: 'Claude 사용량이 잠시 찼어요. 조금 뒤에 다시 해주세요.',
  session_expired: 'claude.ai에 다시 로그인하면 이어서 할 수 있어요.',
  refused: '이 내용은 AI가 도와드리기 어려워요.',
  image_rejected: '이 사진은 읽을 수 없어요. 다른 사진으로 해볼까요?',
};
const GONE = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
const tell = async <T,>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (GONE.includes(code)) {
      useMind(null);
      set({ ai: false });
    }
    throw new ApiError(SAY[code] ?? '지금은 AI가 답하지 못했어요. 조금 뒤 다시 해주세요.', 0);
  }
};
const blob = (i: Img): Blob => new Blob([Uint8Array.from(atob(i.data), (c) => c.charCodeAt(0))], { type: i.type });
const as = (shape: string) => `\n\n다른 말 없이 JSON 하나로만 답하라. 형식: ${shape}`;

async function claude(): Promise<void> {
  const ask = await use<Sample>('sample');
  if (!ask) return;
  const can = await ask.limits().catch(() => ({}) as { images?: object; webSearch?: object });
  const head = (me: Profile, t: LT) => `${SYSTEM}\n\n${context(me, t)}\n\n`;
  const m: Mind = {
    images: !!can.images,
    capture: async (text, imgs, me, t) => cleanItems(await tell(ask.json(head(me, t) + P.capture(text) + as(SHAPE.items), imgs.length ? { images: imgs.map(blob) } : {})), t),
    breakdown: async (title, x, me, t) => cleanBroken(await tell(ask.json(head(me, t) + P.breakdown(title, x) + as(SHAPE.broken), {}))),
    research: async (q, me, t) => {
      if (!can.webSearch) return null;
      // 검색어는 바깥으로 나갈 수 있으니 개인을 알 만한 것은 빼고 묻는다
      const r = await tell(ask.json(head({ ...me, birthYear: undefined, words: [] }, t) + P.research(q) + as(SHAPE.research), { webSearch: true }));
      return { answer: cleanAnswer(r), findings: cleanFindings(r, t, '찾은 곳') };
    },
    draft: async (kind, about, me, t) => (await tell(ask(head(me, t) + P.draft(kind, about, me.name), { cache: false }))).text,
  };
  useMind(m);
  set({ ai: true });
}
async function ears(): Promise<void> {
  const d = await use<Ears>('dictation');
  if (!d) return;
  let said = '';
  let on: ((t: string) => void) | null = null;
  let end: ((err?: string) => void) | null = null;
  d.onPartial(({ text }) => on?.((said + text).trim()));
  d.onFinal(({ text }) => on?.((said = (said + text).trim() + '\n').trim()));
  d.onState(({ state }) => {
    if (state !== 'idle') return;
    end?.();
    on = end = null;
  });
  useEars((f, g) => {
    said = '';
    on = f;
    end = g;
    d.start().catch((e: { code?: string }) => {
      g(e.code === 'not_granted' ? 'not-allowed' : 'aborted');
      on = end = null;
    });
    return () => void d.stop();
  });
  set({});
}
export function wire(): void {
  void claude();
  void ears();
  void use<Downloads>('downloads').then((d) => d && useSaver((filename, data) => d.save({ filename, data }).then(() => true, () => false)));
}

// ── 한 달 쓴 하루 ─────────────────────────────────────────
const DONE: [Cat, string[]][] = [
  ['work', ['보고서 첫 문단', '메일 답장', '발표 자료']], ['study', ['논문 한 쪽', '토익 단어']], ['home', ['설거지', '빨래 개기', '환기']], ['admin', ['관리비 내기', '주소 변경']],
  ['body', ['동네 한 바퀴', '스트레칭']], ['people', ['엄마께 전화', '민수 답장']], ['money', ['가계부 한 줄', '구독 해지']], ['joy', ['기타 10분', '그림 그리기']],
];
const LINES = ['생각보다 괜찮았다', '비가 와서 좋았다', '늦게 일어났지만 전화는 했다', '설거지하니까 마음이 좀 나아졌다'];
/** 꾸며낸 기록이다. 좋은 날도, 아무것도 못 한 날도 섞여 있다 */
export function sample(): void {
  const t = now();
  let z = 11;
  const r = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
  const me: Profile = { ...A.emptyState('').me, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul', roles: ['student', 'renter', 'license'], hard: ['start', 'forget', 'admin'], meds: [{ id: 'md1', name: '아침 약', time: '09:00' }], care: { meal: true, water: false, wash: true, move: false } };
  const today = lifeDay(t, me);
  const out: Entity[] = [{ ...me, onboarded: at(addDays(today, -38), 540) }];
  const skies: Sky[] = ['clear', 'cloud', 'cloud', 'grey', 'rain', 'fog', 'clear', 'cloud'];
  for (let i = 38; i >= 1; i--) {
    const d = addDays(today, -i);
    const sky = pick(skies);
    const n = { clear: 5, cloud: 4, grey: 3, rain: 1, fog: 1 }[sky] + Math.floor(r() * 2) - (r() < 0.3 ? 1 : 0);
    const ev: Ev[] = [];
    if (r() < 0.8) ev.push({ t: at(d, 545), type: 'care', id: 'md1', title: '아침 약', i: 'm' + i });
    for (let j = 0; j < n; j++) {
      const [cat, names] = pick(DONE);
      const title = pick(names);
      const m = 560 + Math.floor((j + r()) * 110);
      const est = 15 + Math.floor(r() * 4) * 5;
      const min = Math.round(est * (1.2 + r() * 0.9));
      ev.push({ t: at(d, m - min), type: 'start', id: `x${i}-${j}`, title, cat, i: `s${i}-${j}` }, { t: at(d, m), type: r() < 0.25 ? 'part' : 'done', id: `x${i}-${j}`, title, cat, min, est, i: `e${i}-${j}` });
    }
    if (r() < 0.3) ev.push({ t: at(d, 700), type: 'stuck', id: `x${i}-0`, why: pick(['big', 'tired', 'fear', 'away']), i: 'k' + i });
    if (r() < 0.3) ev.push({ t: at(d, 900), type: 'rest', title: '쉬기', i: 'r' + i });
    if (r() < 0.6) ev.push({ t: at(d, 1270), type: 'care', id: 'wash', title: '세수', i: 'c' + i });
    out.push({ k: 'day', id: 'd' + d, u: 1, date: d, ev, sky, seen: at(d, 560), line: r() < 0.3 ? pick(LINES) : undefined, closed: r() < 0.7 ? at(d, 1400) : undefined } as DayLog);
  }
  // 오늘 안에 들어갈 약속 하나: 두세 시간 뒤, 너무 늦으면 내일
  const h = Math.floor(minOfDay(t) / 60) + 3;
  const visit = h < 20 && h > 9 ? `오늘 ${h}시 상담` : '내일 오후 2시 상담';
  for (const x of understand(`${visit}\n금요일까지 통계 과제 제출\n교수님께 메일\n빨래\n내일 4시 치과\n매주 수요일 분리수거\n여권은 책상 두 번째 서랍에 있음\n30만원짜리 헤드폰 사고 싶다\n도서관 책 반납\n친구 생일 선물 고르기\n자소서 초안\n방 정리\n토요일 6시 저녁 약속`, t)) {
    if (x.type === 'task') {
      const y = makeTask(x, t);
      out.push(y.title === '상담' ? { ...y, travel: 40 } : y);
    } else if (x.type === 'memo') out.push(A.newMemo(x.text, t));
    else if (x.type === 'park') out.push(A.newPark(x.text, t));
  }
  act(out.map((e) => A.touch(e, {})));
}
