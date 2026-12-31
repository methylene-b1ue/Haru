import { spawn, type ChildProcess } from 'node:child_process'
import { createPublicKey, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const got: { url: string; auth: string; len: number; ttl: string }[] = []
let status = 201, push: Server, app: ChildProcess, base = '', host = '', data = ''
const post = (p: string, b: unknown, type = 'application/json') => fetch(base + p, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(b) })
const until = async (f: () => boolean, ms = 4000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 40)); return f() }

beforeAll(async () => {
  push = createServer((req, res) => { let n = 0; req.on('data', (c) => (n += c.length)); req.on('end', () => { got.push({ url: req.url!, auth: req.headers.authorization ?? '', len: n, ttl: String(req.headers.ttl) }); res.writeHead(status); res.end() }) })
  await new Promise<void>((r) => push.listen(0, '127.0.0.1', r))
  host = '127.0.0.1:' + (push.address() as AddressInfo).port
  data = mkdtempSync(join(tmpdir(), 'haru-'))
  const dist = mkdtempSync(join(tmpdir(), 'haru-dist-')); writeFileSync(join(dist, 'index.html'), '<title>하루</title>')
  const port = 20000 + Math.floor(Math.random() * 20000)
  base = 'http://127.0.0.1:' + port
  app = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: String(port), DATA: data, DIST: dist, PUSH_HOSTS: host, TICK_MS: '80' }, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((r) => app.stdout!.once('data', r))
})
afterAll(() => { app.kill(); push.close() })

describe('알림 서버', () => {
  it('때가 되면 내용 없는 신호를, 올바른 서명으로 한 번만 보낸다', async () => {
    const { key } = (await (await fetch(base + '/api/push/key')).json()) as { key: string }
    const r = await post('/api/push/on', { sub: { endpoint: `http://${host}/a` }, times: [Date.now() + 5200, Date.now() + 9e8] })
    expect(r.status).toBe(200)
    expect(await until(() => got.some((g) => g.url === '/a'))).toBe(true)
    await new Promise((x) => setTimeout(x, 300))
    const mine = got.filter((g) => g.url === '/a')
    expect(mine).toHaveLength(1)
    expect(mine[0].len).toBe(0)
    const [, jwt, k] = mine[0].auth.match(/^vapid t=(.+), k=(.+)$/)!
    expect(k).toBe(key)
    const raw = Buffer.from(key, 'base64url')
    const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
    const [h, p, sig] = jwt.split('.')
    expect(verify('sha256', Buffer.from(h + '.' + p), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))).toBe(true)
    const claim = JSON.parse(Buffer.from(p, 'base64url').toString())
    expect(claim.aud).toBe('http://' + host)
    expect(claim.exp - Date.now() / 1000).toBeLessThan(86400)
  })
  it('푸시 주소와 시각만 저장한다', async () => {
    await post('/api/push/on', { sub: { endpoint: `http://${host}/secret` }, times: [Date.now() + 9e8], title: '정신과 약', note: '비밀' })
    expect(await until(() => { try { return readFileSync(join(data, 'subs.json'), 'utf8').includes('/secret') } catch { return false } })).toBe(true)
    const s = readFileSync(join(data, 'subs.json'), 'utf8')
    expect(s).not.toMatch(/정신과|비밀|keys|p256dh/)
  })
  it('알림을 끈 기기는 지운다', async () => {
    status = 410
    await post('/api/push/on', { sub: { endpoint: `http://${host}/gone` }, times: [Date.now() + 5100, Date.now() + 5300] })
    expect(await until(() => got.some((g) => g.url === '/gone'))).toBe(true)
    await new Promise((x) => setTimeout(x, 300))
    expect(readFileSync(join(data, 'subs.json'), 'utf8')).not.toContain('/gone')
    status = 201
  })
  it('푸시 서비스가 아닌 주소와 이상한 요청은 받지 않는다', async () => {
    for (const endpoint of ['http://169.254.169.254/latest', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:22/x', 'file:///etc/passwd', 5])
      expect((await post('/api/push/on', { sub: { endpoint }, times: [Date.now() + 1e6] })).status).toBe(400)
    expect((await post('/api/push/on', { sub: {} }, 'text/plain')).status).toBe(405)
    expect((await post('/api/push/on', { x: 'a'.repeat(20000) }).catch(() => ({ status: 413 }))).status).toBeGreaterThanOrEqual(400)
  })
  it('앱 파일만 내어 주고 바깥 경로는 막는다', async () => {
    const r = await fetch(base + '/')
    expect(await r.text()).toContain('하루')
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'")
    for (const p of ['/..%2f..%2fetc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/data/key.json', '/%']) expect((await fetch(base + p)).status).toBeGreaterThanOrEqual(400)
  })
})
