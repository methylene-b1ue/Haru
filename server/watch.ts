import type { Entity, Finding, LT, State, Watch } from '../shared/types.ts';
import { diff, minOfDay } from '../shared/time.ts';
import { touch } from '../shared/act.ts';
import { uid } from '../shared/breakdown.ts';
import { findingOf, pageTitle, posts, relevant, toText, type Post } from '../shared/notice.ts';
import { readIcs } from '../shared/ics.ts';
import { cleanFindings } from '../shared/prompts.ts';
import { getPage } from './net.ts';
import { ai, aiOn } from './ai.ts';

export const watchDue = (w: Watch, now: LT): boolean => !w.del && (!w.checked || (diff(w.checked, now) >= (w.type === 'ics' ? 120 : w.ok === false ? 360 : 240) && minOfDay(now) >= 420 && minOfDay(now) <= 1320));

/** 주소를 처음 받았을 때: 무엇인지 알아보고 이름을 붙인다 */
export async function probe(url: string): Promise<{ url: string; name: string; type: Watch['type']; posts: Post[] }> {
  const p = await getPage(url);
  if (/BEGIN:VCALENDAR/.test(p.text.slice(0, 400))) return { url: p.url, name: (/^X-WR-CALNAME:(.+)$/m.exec(p.text)?.[1] ?? '내 캘린더').trim().slice(0, 40), type: 'ics', posts: [] };
  const host = new URL(p.url).hostname.replace(/^www\./, '');
  return { url: p.url, name: (pageTitle(p.text).split(/\s*[|<>»:]\s*|\s+-\s+/)[0] || host).slice(0, 30), type: 'page', posts: posts(p.text, p.url) };
}

/** 한 곳을 확인하고 바뀐 것만 돌려준다 */
export async function check(s: State, w: Watch, now: LT, useAi: () => boolean): Promise<Entity[]> {
  let page;
  try {
    page = await getPage(w.url);
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return [touch(w, { checked: now, ok: false, err: /[가-힣]/.test(m) ? m : '사이트에 연결하지 못했어요' })];
  }
  if (w.type === 'ics') {
    if (!/BEGIN:VCALENDAR/.test(page.text)) return [touch(w, { checked: now, ok: false, err: '캘린더 주소가 아니에요' })];
    const events = readIcs(page.text, s.me.tz, now);
    return [touch(w, { checked: now, ok: true, err: undefined, events, count: events.length })];
  }
  const list = posts(page.text, page.url);
  if (!list.length) return [touch(w, { checked: now, ok: false, err: '글 목록을 찾지 못했어요. 게시판 목록 주소를 주면 볼 수 있어요' })];
  const first = !w.seen.length;
  const fresh = list.filter((p) => !w.seen.includes(p.id));
  const seen = [...list.map((p) => p.id), ...w.seen.filter((x) => !list.some((p) => p.id === x))].slice(0, 300);
  const done = touch(w, { checked: now, ok: true, err: undefined, seen, count: list.length });
  // 처음엔 이미 올라와 있는 글 중에서도 아직 열려 있는 것을 찾는다
  const pool = fresh.map((p) => ({ p, r: relevant(p.title, s.me, w.words) })).filter((x) => x.r >= 2).sort((a, b) => b.r - a.r).slice(0, 8);
  if (!pool.length) return [done];
  const full = await Promise.all(
    pool.map(async ({ p, r }) => {
      let body = '';
      if (p.url !== page.url) body = await getPage(p.url).then((x) => toText(x.text), () => '');
      return { p, r, body: around(body, p.title) };
    }),
  );
  let out: Finding[] = [];
  let usedAi = false;
  if (aiOn() && useAi()) {
    try {
      const raw = await ai.notices(s.me, now, w.name, full.map((x, i) => ({ i, title: x.p.title, body: x.body })), w.words);
      out = cleanFindings(raw, now, w.name).map(({ i, ...f }) => ({ ...f, k: 'find' as const, id: uid('f'), u: Date.now(), state: 'new' as const, at: now, from: w.name, url: full[i ?? -1]?.p.url ?? f.url ?? w.url }));
      usedAi = true;
    } catch {
      /* 규칙으로 이어간다 */
    }
  }
  if (!usedAi) out = full.flatMap((x) => findingOf(x.p, x.body, w, now) ?? []).filter((f) => f.due || !first);
  const known = new Set(s.finds.filter((f) => !f.del).map((f) => f.title));
  return [done, ...out.filter((f) => !known.has(f.title)).slice(0, 5)];
}

/** 본문에서 제목이 마지막으로 나온 곳부터 읽는다 (앞쪽 메뉴를 건너뛴다) */
function around(body: string, title: string): string {
  const k = title.slice(0, 14);
  const i = body.indexOf(k, Math.max(0, body.indexOf(k) + 1)) >= 0 ? body.indexOf(k, body.indexOf(k) + 1) : body.indexOf(k);
  return body.slice(Math.max(0, i), Math.max(0, i) + 8000);
}
