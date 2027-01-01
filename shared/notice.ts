import type { Finding, LT, Profile, Role, Watch } from './types.ts';
import { breakdown } from './breakdown.ts';
import { extractSpans } from './kdate.ts';
import { uid } from './breakdown.ts';

/** 게시판 HTML에서 글 목록을 찾아낸다. 사이트마다 다른 구조를 링크 주소의 '모양'으로 묶어 알아본다. */
export interface Post {
  id: string;
  title: string;
  url: string;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', sim: '~' };
export const unescape = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, n) => (d ? cp(+d) : h ? cp(parseInt(h, 16)) : (ENT[n.toLowerCase()] ?? m)));
const cp = (n: number) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '');
const bare = (h: string) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|select|template)\b[\s\S]*?<\/\1\s*>/gi, '');

export function toText(html: string): string {
  return unescape(
    bare(html)
      .replace(/<(?:nav|header|footer)\b[\s\S]*?<\/(?:nav|header|footer)\s*>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d|\/dd|\/dt)\b[^>]*>/gi, '\n')
      .replace(/<\/t[dh]\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ''),
  ).replace(/[ \t\u00a0\u200b]+/g, ' ').replace(/ ?\n[\n ]*/g, '\n').trim();
}

export const pageTitle = (html: string): string => unescape((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ')).trim().slice(0, 80);

const cleanTitle = (s: string) =>
  s.replace(/\s+/g, ' ').replace(/^(?:공지|필독|NEW|N|No\.?\s*\d+|\d+)\s+(?=\S)/i, '').replace(/\s*(?:새\s?글|새로운\s*글|NEW|첨부파일|첨부|파일|더보기|자세히\s*보기)\s*$/gi, '').replace(/\s+\S{0,16}\s*·?\s*20\d\d[.\-]\s?\d{1,2}[.\-]\s?\d{1,2}\.?(?:\s*(?:조회|hit)?\s*\d*)?$/i, '').trim();

export function posts(html: string, base: string): Post[] {
  const groups = new Map<string, Map<string, Post>>();
  const h = bare(html);
  for (const m of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attr = m[1];
    const text = unescape(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const titleAttr = unescape(/\btitle\s*=\s*["']([^"']{8,})["']/i.exec(attr)?.[1] ?? '');
    const title = cleanTitle(text.length >= 8 ? text : titleAttr);
    if (title.length < 8 || title.length > 160) continue;
    const href = unescape(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attr)?.slice(1).find(Boolean) ?? '').trim();
    const js = (/^javascript:/i.test(href) ? href : '') + ' ' + unescape(/\bonclick\s*=\s*"([^"]*)"/i.exec(attr)?.[1] ?? /\bonclick\s*=\s*'([^']*)'/i.exec(attr)?.[1] ?? '');
    let key: string;
    let url: string;
    let id: string;
    if (!href || href === '#' || /^(javascript|#)/i.test(href)) {
      const call = /([\w$.]+)\s*\(([^)]*\d[^)]*)\)/.exec(js);
      if (!call) continue;
      key = 'js:' + call[1];
      url = base;
      id = `${call[1]}(${call[2].replace(/['"\s]/g, '')})`;
    } else {
      let u: URL;
      try {
        u = new URL(href, base);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      u.pathname = u.pathname.replace(/;jsessionid=[^/?]*/i, '');
      const q = [...u.searchParams].map(([k, v]) => `${k}=${/\d/.test(v) ? '#' : v}`).sort().join('&');
      key = u.host + u.pathname.replace(/\d+/g, '#') + '?' + q;
      url = u.href;
      for (const k of ['page', 'pageIndex', 'currentPage', 'searchStr', 'searchType', 'searchKeyword', 'pageNo']) u.searchParams.delete(k);
      id = u.pathname + u.search;
      if (!/\d/.test(id)) continue;
    }
    if (!groups.has(key)) groups.set(key, new Map());
    const g = groups.get(key)!;
    const old = g.get(id);
    if (!old || title.length < old.title.length) g.set(id, { id, title, url });
  }
  let best: Post[] = [];
  let top = 0;
  for (const g of groups.values()) {
    const xs = [...g.values()];
    if (xs.length < 3) continue;
    const ko = xs.filter((x) => /[가-힣]{3}/.test(x.title)).length / xs.length;
    const words = xs.filter((x) => /안내|공지|신청|모집|접수|선발|일정|공고|결과|장학|제출|기간|20\d\d/.test(x.title)).length / xs.length;
    const len = Math.min(1, xs.reduce((a, x) => a + x.title.length, 0) / xs.length / 22);
    const sc = Math.min(xs.length, 15) * (0.2 + ko * 0.4 + words * 1.6) * (0.4 + len);
    if (sc > top) [top, best] = [sc, xs];
  }
  return best;
}

const ROLE_WORDS: Record<Role, RegExp> = {
  student: /장학|수강\s*신청|등록금|휴학|복학|졸업|계절\s*학기|학자금|국가\s*근로|기숙사|생활관|교환\s*학생|전과|복수\s*전공|성적|학점|시험|멘토|캠프|특강|공모|봉사|현장\s*실습/,
  worker: /연말정산|근로|직장|재직|건강검진|교육\s*신청/,
  freelance: /소득세|부가가치세|사업자|소상공인|프리랜서/,
  jobless: /채용|취업|일자리|구직|내일배움|실업|인턴|훈련/,
  renter: /월세|임대|전세|주거|청약|주택/,
  home: /재산세|주택|아파트|관리비/,
  car: /자동차|주차|과태료|친환경차/,
  parent: /보육|유치원|돌봄|아동|육아|학교|급식|방과\s*후/,
  license: /면허/,
  passport: /여권/,
};
const CALL = /신청|접수|모집|선발|등록|제출|납부|추천|지원|공모|예약|조사|참가|마감|일정|기간/;
const PAST = /결과|합격자|당첨|선정자|발표|완료|종료|마감되었|후기|인터뷰|보도자료/;

export function relevant(title: string, me: Profile, words: string[]): number {
  const t = title.replace(/\s+/g, ' ');
  let s = 0;
  for (const w of [...words, ...me.words]) if (w && t.replace(/\s/g, '').includes(w.replace(/\s/g, ''))) s += 4;
  for (const r of me.roles) if (ROLE_WORDS[r].test(t)) s += 2;
  if (CALL.test(t)) s += 1;
  if (PAST.test(t) && !/~|까지|기한\s*연장/.test(t)) s -= 4;
  return s;
}

/** 글 하나 → 챙길 일. 마감을 못 찾으면 지어내지 않고 비워둔다 */
export function findingOf(p: Post, body: string, w: Watch, now: LT): Finding | null {
  const sp = extractSpans(p.title, now)[0] ?? extractSpans(body.slice(0, 12000), now)[0];
  const title = p.title.replace(/\(?\s*~\s*\d{1,2}\s*[./]\s*\d{1,2}[^)]*\)?\s*$/, '').replace(/\s*\((?:기간|신청|접수)?[^)]*~[^)]*\)?\s*$/, '').replace(/^\[[^\]]{1,10}\]\s*/, '').trim() || p.title;
  const b = breakdown(/신청|접수|모집|선발|추천/.test(title) ? title : title + ' 신청');
  return {
    k: 'find', id: uid('f'), u: Date.now(), title: title.slice(0, 90), why: sp ? `공지에서 ‘${sp.quote.slice(0, 70)}’ 부분을 찾았어요.` : '날짜는 못 찾았어요. 글을 한 번 열어봐 주세요.',
    due: sp?.end, start: sp?.start && sp.start > now ? sp.start : undefined, hard: sp ? true : undefined,
    steps: [{ t: '공지 열어서 조건 확인', min: 3 }, ...b.steps.slice(0, 4)], docs: [], url: p.url, from: w.name, quote: sp?.quote, state: 'new', at: now, cat: b.cat === 'work' ? 'admin' : b.cat, key: undefined,
  };
}
