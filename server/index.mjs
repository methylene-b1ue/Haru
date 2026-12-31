// 하루 서버(선택). 딸린 패키지 없이 Node 20 이상에서 돈다.
//  1) 빌드된 앱(dist)을 내어 준다.
//  2) 정해 둔 시각에 웹 푸시로 '지금'이라는 빈 신호를 보낸다.
// 저장하는 것은 푸시 주소와 시각뿐이다. 무슨 일인지는 서버에 오지 않는다.
import { createHash, createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const DIST = resolve(process.env.DIST ?? join(HERE, '../dist'))
const DATA = resolve(process.env.DATA ?? join(HERE, 'data'))
const PORT = +(process.env.PORT ?? 8080)
/** 푸시 회사가 문제가 생겼을 때 연락할 주소. 'mailto:…'나 'https://…' */
const CONTACT = process.env.VAPID_CONTACT ?? 'https://example.invalid'
const MAX_SUBS = +(process.env.MAX_SUBS ?? 20000), MAX_TIMES = 100, HORIZON = 15 * 86400e3
/** 아무 주소로나 요청을 보내지 않도록, 실제 푸시 서비스만 받는다. 시험할 때만 PUSH_HOSTS로 넓힌다. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^(.+\.)?push\.services\.mozilla\.com$/, /^(.+\.)?push\.apple\.com$/, /^(.+\.)?notify\.windows\.com$/]
const EXTRA = (process.env.PUSH_HOSTS ?? '').split(',').filter(Boolean)

mkdirSync(DATA, { recursive: true, mode: 0o700 })
const at = (n) => join(DATA, n)
const put = (n, v) => { writeFileSync(at(n) + '.tmp', JSON.stringify(v), { mode: 0o600 }); renameSync(at(n) + '.tmp', at(n)) }

// ── 서버 열쇠(VAPID) ──
if (!existsSync(at('key.json'))) put('key.json', generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }))
const jwk = JSON.parse(readFileSync(at('key.json'), 'utf8'))
const priv = createPrivateKey({ key: jwk, format: 'jwk' })
const b64 = (x) => Buffer.from(x).toString('base64url')
export const PUBLIC = b64(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]))
function auth(origin) {
  const body = `${b64('{"typ":"JWT","alg":"ES256"}')}.${b64(JSON.stringify({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }))}`
  return `vapid t=${body}.${b64(sign('sha256', Buffer.from(body), { key: priv, dsaEncoding: 'ieee-p1363' }))}, k=${PUBLIC}`
}

// ── 구독 ──
const subs = new Map(existsSync(at('subs.json')) ? JSON.parse(readFileSync(at('subs.json'), 'utf8')) : [])
let dirty = false
const save = () => { if (dirty) { dirty = false; put('subs.json', [...subs]) } }
const okEndpoint = (s) => { try { const u = new URL(s); return s.length < 1000 && (EXTRA.includes(u.host) || (u.protocol === 'https:' && !u.port && HOSTS.some((h) => h.test(u.hostname)))) } catch { return false } }

async function ring(endpoint) {
  const u = new URL(endpoint)
  try {
    const r = await fetch(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { TTL: '1800', Urgency: 'high', Authorization: auth(u.origin), 'Content-Length': '0' } })
    if (r.status === 404 || r.status === 410) { subs.delete(endpoint); dirty = true } // 앱을 지웠거나 알림을 껐다
    else if (!r.ok) console.warn('푸시 거절', u.hostname, r.status)
  } catch (e) { console.warn('푸시 실패', u.hostname, e.name) }
}
async function tick() {
  const now = Date.now(), jobs = []
  for (const [ep, s] of subs) {
    const due = s.filter((t) => t <= now + 5000)
    if (!due.length) continue
    const rest = s.filter((t) => t > now + 5000)
    rest.length ? subs.set(ep, rest) : subs.delete(ep)
    dirty = true
    if (due.some((t) => t > now - 20 * 60e3)) jobs.push(ep) // 너무 늦은 신호는 보내지 않는다
  }
  save()
  for (let i = 0; i < jobs.length; i += 50) await Promise.all(jobs.slice(i, i + 50).map(ring))
  save()
}
const EVERY = +(process.env.TICK_MS ?? 10000)
setInterval(() => void tick(), EVERY).unref?.()

// ── 웹 ──
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const SAFE = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self), accelerometer=(self), gyroscope=(self), screen-wake-lock=(self)',
}
const send = (res, code, body, type = 'application/json', head = {}) => { res.writeHead(code, { ...SAFE, 'Content-Type': type, ...head }); res.end(body) }
const json = (req) => new Promise((ok, no) => {
  let n = 0; const xs = []
  req.on('data', (c) => { n += c.length; if (n > 16384) { no(new Error('big')); req.destroy() } else xs.push(c) })
  req.on('end', () => { try { ok(JSON.parse(Buffer.concat(xs).toString())) } catch (e) { no(e) } }); req.on('error', no)
})
// 한 주소에서 1분에 60번까지. 주소 자체는 남기지 않는다.
let hits = new Map(); setInterval(() => { hits = new Map() }, 60000).unref?.()
// 앞에 프록시가 있는 곳(대부분의 호스팅)에서는 TRUST_PROXY=1로 두어야 사람마다 따로 센다
const who = (req) => (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim()) || req.socket.remoteAddress || ''
const busy = (req) => { const k = createHash('sha256').update(PUBLIC + who(req)).digest('hex'); const n = (hits.get(k) ?? 0) + 1; hits.set(k, n); return n > 60 }

export const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (path === '/healthz') return send(res, 200, '{"ok":true}')
    if (path === '/api/push/key' && req.method === 'GET') return send(res, 200, JSON.stringify({ key: PUBLIC }), undefined, { 'Cache-Control': 'no-store' })
    if (path.startsWith('/api/')) {
      if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 405, '{}')
      if (busy(req)) return send(res, 429, '{}')
      const b = await json(req)
      if (path === '/api/push/on') {
        const ep = b?.sub?.endpoint, now = Date.now()
        if (typeof ep !== 'string' || !okEndpoint(ep) || !Array.isArray(b.times)) return send(res, 400, '{}')
        if (!subs.has(ep) && subs.size >= MAX_SUBS) return send(res, 503, '{}')
        const times = [...new Set(b.times.filter((t) => Number.isFinite(t) && t > now && t < now + HORIZON))].sort((x, y) => x - y).slice(0, MAX_TIMES)
        times.length ? subs.set(ep, times) : subs.delete(ep)
        dirty = true; return send(res, 200, '{"ok":true}')
      }
      if (path === '/api/push/off') { if (subs.delete(b?.endpoint)) dirty = true; return send(res, 200, '{"ok":true}') }
      return send(res, 404, '{}')
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '')
    let file = resolve(DIST, '.' + (path.endsWith('/') ? path + 'index.html' : path))
    if (file !== DIST && !file.startsWith(DIST + sep)) return send(res, 404, '', 'text/plain')
    if (!(await stat(file).catch(() => null))?.isFile()) return send(res, 404, '없는 주소예요.', 'text/plain; charset=utf-8')
    const body = await readFile(file)
    send(res, 200, req.method === 'HEAD' ? undefined : body, TYPE[extname(file)] ?? 'application/octet-stream', { 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
  } catch (e) { if (!res.headersSent) send(res, e.message === 'big' ? 413 : 400, '{}') }
})
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { save(); process.exit(0) })
server.listen(PORT, () => console.log(`하루가 ${PORT}번 문에서 열렸어요`))
