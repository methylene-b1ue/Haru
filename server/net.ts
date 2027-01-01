import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';

/** 사용자가 준 주소를 대신 열어보는 안전한 요청기. 내부망 주소는 접속 직전 DNS 결과로 막는다. */
export function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  const m = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (m) return privateIp(m[1]);
  return !/^[23]/.test(x) || x.startsWith('2001:db8') || x.startsWith('2002:') || x.startsWith('64:ff9b');
}
const TEST = () => process.env.HARU_TEST_FETCH; // 테스트에서만 허용할 origin
const MAX = 3_000_000;
const UA = 'Mozilla/5.0 (compatible; HaruNoticeReader/1.0)';

export function checkUrl(s: string): URL {
  const u = new URL(s);
  if (!/^https?:$/.test(u.protocol)) throw new Error('http로 시작하는 주소만 볼 수 있어요');
  if (u.origin === TEST()) return u;
  if (u.username || u.password) throw new Error('아이디가 들어간 주소는 쓸 수 없어요');
  if (u.port && !['80', '443', '8080', '8443'].includes(u.port)) throw new Error('쓸 수 없는 주소예요');
  const h = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(h) ? privateIp(h) : !h.includes('.') || /\.(local|internal|localhost|home|lan)$/.test(h)) throw new Error('쓸 수 없는 주소예요');
  return u;
}

interface Raw {
  status: number;
  loc?: string;
  type: string;
  body: Buffer;
}
function direct(u: URL): Promise<Raw> {
  return new Promise((ok, no) => {
    const allow = u.origin === TEST();
    const req = (u.protocol === 'https:' ? https : http).request(
      u,
      {
        headers: { 'User-Agent': UA, Accept: 'text/html,text/calendar,*/*;q=0.5', 'Accept-Language': 'ko-KR,ko;q=0.9', 'Accept-Encoding': 'gzip, br' },
        timeout: 12_000,
        signal: AbortSignal.timeout(30_000),
        lookup: (host, opt, cb) =>
          lookup(host, { ...opt, all: true }, (e, as) => {
            if (e) return cb(e, '', 4);
            const good = as.filter((a) => allow || !privateIp(a.address));
            if (!good.length) return cb(new Error('쓸 수 없는 주소예요'), '', 4);
            if ((opt as { all?: boolean }).all) return (cb as unknown as (e: null, a: typeof good) => void)(null, good);
            cb(null, good[0].address, good[0].family);
          }),
      },
      (res) => {
        const enc = res.headers['content-encoding'];
        const s = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
        const parts: Buffer[] = [];
        let n = 0;
        s.on('data', (c: Buffer) => {
          n += c.length;
          if (n > MAX) req.destroy(new Error('페이지가 너무 커요'));
          else parts.push(c);
        });
        s.on('error', no);
        res.on('error', no);
        s.on('end', () => ok({ status: res.statusCode ?? 0, loc: res.headers.location, type: res.headers['content-type'] ?? '', body: Buffer.concat(parts) }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('응답이 너무 늦어요')));
    req.on('error', no);
    req.end();
  });
}
/** 회사·클라우드의 나가는 프록시가 강제되는 환경 */
async function viaFetch(u: URL): Promise<Raw> {
  const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(15_000) });
  const body = Buffer.from(await r.arrayBuffer());
  if (body.length > MAX) throw new Error('페이지가 너무 커요');
  return { status: r.status, loc: r.headers.get('location') ?? undefined, type: r.headers.get('content-type') ?? '', body };
}

export async function getPage(url: string): Promise<{ url: string; text: string; type: string }> {
  let u = checkUrl(url.replace(/^webcal:/i, 'https:'));
  for (let i = 0; i < 5; i++) {
    const r = await (process.env.NODE_USE_ENV_PROXY && process.env.HTTPS_PROXY && u.origin !== TEST() ? viaFetch(u) : direct(u));
    if (r.status >= 300 && r.status < 400 && r.loc) {
      u = checkUrl(new URL(r.loc, u).href);
      continue;
    }
    if (r.status >= 400) throw new Error(r.status === 404 ? '페이지가 없어요 (404)' : r.status === 401 || r.status === 403 ? '로그인이 필요하거나 막힌 페이지예요' : `페이지가 열리지 않아요 (${r.status})`);
    const head = r.body.subarray(0, 2048).toString('latin1');
    const cs = (/charset=["']?([\w-]+)/i.exec(r.type)?.[1] ?? /charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8').toLowerCase();
    return { url: u.href, type: r.type, text: new TextDecoder(/euc-kr|ks_c|cp949|ksc/.test(cs) ? 'euc-kr' : 'utf-8').decode(r.body) };
  }
  throw new Error('주소가 계속 다른 곳으로 넘어가요');
}
