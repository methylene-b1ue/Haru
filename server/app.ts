import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Entity } from '../shared/types.ts';
import { nowIn } from '../shared/time.ts';
import { perform } from '../shared/remote.ts';
import { isCrisis } from '../shared/capture.ts';
import { writeIcs } from '../shared/ics.ts';
import { cleanAnswer, cleanBroken, cleanFindings, cleanItems } from '../shared/prompts.ts';
import { tzOk, type Db } from './db.ts';
import type { Agent } from './agent.ts';
import { ai, aiOn, AiError, type Img } from './ai.ts';
import { pushHostOk, type Sub } from './push.ts';
import { probe } from './watch.ts';

type Env = { Variables: { uid: string; tz: string } };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const secret = () => randomBytes(24).toString('base64url');
const Tz = z.string().max(60).refine(tzOk);
/** 한 사람이 쓸 수 있는 저장 공간. 10년을 써도 남는다 */
const ROOM = 30_000_000;
const Ent = z.looseObject({ id: z.string().min(1).max(80), u: z.number().finite(), k: z.enum(['task', 'day', 'watch', 'find', 'park', 'memo', 'me', 'live']) });

export function makeApp(db: Db, agent: Agent, o: { invite?: string } = {}) {
  const app = new Hono<Env>();
  const hits = new Map<string, { n: number; t: number }>();
  /** 분당 횟수 제한 */
  const over = (key: string, max: number, ms = 60_000): boolean => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 3_600_000) hits.delete(k);
    const h = hits.get(key);
    if (!h || now - h.t > ms) {
      hits.set(key, { n: 1, t: now });
      return false;
    }
    return ++h.n > max;
  };
  const ip = (c: Context) => (process.env.HARU_TRUST_PROXY ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() : undefined) ?? (c.env as { incoming?: { socket?: { remoteAddress?: string } } })?.incoming?.socket?.remoteAddress ?? 'x';

  app.onError((e, c) => {
    if (e instanceof AiError) return c.json({ error: e.message }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return c.json({ error: '요청을 이해하지 못했어요.' }, 400);
    console.error('[app]', e);
    return c.json({ error: '서버에 문제가 생겼어요.' }, 500);
  });
  app.use('/api/*', bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ error: '너무 커요. 사진을 줄여주세요.' }, 413) }));
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  app.get('/api/hello', (c) => c.json({ haru: 1, ai: aiOn(), vapid: agent.vapid.pub, invite: !!o.invite }));

  // ── 계정: 가입 없이 기기마다 열쇠 하나
  app.post('/api/join', async (c) => {
    if (over('join:' + ip(c), 10, 3_600_000)) return c.json({ error: '잠시 뒤 다시 해주세요.' }, 429);
    const b = z.object({ tz: Tz, invite: z.string().max(200).optional() }).parse(await c.req.json());
    if (o.invite) {
      const [x, y] = [hash(b.invite ?? ''), hash(o.invite)].map((h) => Buffer.from(h));
      if (!timingSafeEqual(x, y)) return c.json({ error: '초대 코드가 필요해요.', invite: true }, 403);
    }
    const [id, token, feed] = [secret(), secret(), secret()];
    db.run('INSERT INTO user VALUES(?,?,?,?,?,?)', id, hash(token), feed, b.tz, Date.now(), Date.now());
    return c.json({ token, feed });
  });
  app.post('/api/pair/use', async (c) => {
    if (over('pair:' + ip(c), 8, 600_000) || over('pair:all', 200, 600_000)) return c.json({ error: '여러 번 틀렸어요. 10분 뒤 다시 해주세요.' }, 429);
    const { code } = z.object({ code: z.string().max(12) }).parse(await c.req.json());
    const r = db.get<{ uid: string }>('SELECT uid FROM pair WHERE code=? AND exp>?', hash(code.replace(/\D/g, '')), Date.now());
    if (!r) return c.json({ error: '코드가 맞지 않거나 시간이 지났어요.' }, 404);
    db.run('DELETE FROM pair WHERE uid=?', r.uid);
    // 열쇠는 해시로만 보관하므로, 새 기기에는 새 열쇠를 준다
    const token = secret();
    db.run('INSERT INTO kv VALUES(?,?)', 'tok:' + hash(token), r.uid);
    return c.json({ token, feed: db.get<{ feed: string }>('SELECT feed FROM user WHERE id=?', r.uid)!.feed });
  });

  app.use('/api/me/*', async (c, next) => {
    const h = hash((c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, ''));
    const u = db.get<{ id: string; tz: string }>('SELECT id, tz FROM user WHERE token=? OR id=(SELECT v FROM kv WHERE k=?)', h, 'tok:' + h);
    if (!u) return c.json({ error: '연결이 끊겼어요.', auth: true }, 401);
    if (over('u:' + u.id, 240)) return c.json({ error: '잠시만요, 너무 빨라요.' }, 429);
    c.set('uid', u.id);
    c.set('tz', u.tz);
    db.run('UPDATE user SET seen=? WHERE id=?', Date.now(), u.id);
    await next();
  });
  const me = new Hono<Env>();
  const now = (c: Context<Env>) => nowIn(c.get('tz'));

  me.post('/sync', async (c) => {
    const b = z.object({ rev: z.number(), push: z.array(Ent).max(2000) }).parse(await c.req.json());
    const uid = c.get('uid');
    const max = Date.now() + 120_000; // 시계가 앞선 기기가 영원히 이기지 않게
    if (b.push.length && db.size(uid) > ROOM) return c.json({ error: '저장 공간이 가득 찼어요. 설정에서 내보낸 뒤 오래된 걸 지워주세요.' }, 413);
    if (b.push.length) db.save(uid, b.push.map((e) => ({ ...e, u: Math.min(e.u, max) })) as unknown as Entity[]);
    const rev = db.rev(uid);
    // 서버가 초기화됐으면 클라이언트가 전부 다시 올리게 한다
    return c.json({ rev, pull: db.since(uid, b.rev > rev ? 0 : b.rev), reset: b.rev > rev || undefined });
  });
  me.post('/act', async (c) => {
    const b = z.object({ a: z.string().max(40), id: z.string().max(80).optional() }).parse(await c.req.json());
    const es = perform(db.load(c.get('uid')), b.a, b.id, now(c));
    db.save(c.get('uid'), es);
    return c.json({ n: es.length });
  });

  me.post('/sub', async (c) => {
    const b = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }).parse(await c.req.json());
    if (!pushHostOk(b.endpoint)) return c.json({ error: '이 브라우저의 알림은 아직 보낼 수 없어요.' }, 400);
    db.run('INSERT INTO sub(uid, endpoint, p256dh, auth) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET uid=excluded.uid, p256dh=excluded.p256dh, auth=excluded.auth', c.get('uid'), b.endpoint, b.keys.p256dh, b.keys.auth);
    return c.json({ ok: 1 });
  });
  me.delete('/sub', async (c) => {
    const b = z.object({ endpoint: z.string().max(1000) }).parse(await c.req.json());
    db.run('DELETE FROM sub WHERE uid=? AND endpoint=?', c.get('uid'), b.endpoint);
    return c.json({ ok: 1 });
  });
  me.post('/sub/test', async (c) => {
    if (over('test:' + c.get('uid'), 5)) return c.json({ error: '잠시 뒤 다시 해주세요.' }, 429);
    const subs = db.all<Sub>('SELECT endpoint, p256dh, auth FROM sub WHERE uid=?', c.get('uid'));
    const n = await agent.push(subs, { key: 'hello', type: 'brief', title: '이렇게 말 걸게요', body: '버튼만 눌러도 대답이 돼요. 앱을 열지 않아도 괜찮아요.', acts: [{ a: 'ok', t: '좋아요' }], go: '#now' });
    return c.json({ n });
  });

  // ── 지켜보기
  me.post('/probe', async (c) => {
    if (over('probe:' + c.get('uid'), 10)) return c.json({ error: '잠시 뒤 다시 해주세요.' }, 429);
    const b = z.object({ url: z.string().max(2000) }).parse(await c.req.json());
    try {
      const p = await probe(b.url);
      return c.json({ url: p.url, name: p.name, type: p.type, count: p.posts.length, sample: p.posts.slice(0, 3).map((x) => x.title) });
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      return c.json({ error: /[가-힣]/.test(m) ? m : '이 주소를 열지 못했어요.' }, 422);
    }
  });
  me.post('/look', async (c) => {
    if (over('look:' + c.get('uid'), 10)) return c.json({ error: '방금 확인했어요. 조금 뒤 다시 볼게요.' }, 429);
    const b = z.object({ id: z.string().max(80) }).parse(await c.req.json());
    const es = await agent.look(c.get('uid'), b.id, now(c));
    return c.json({ found: es.filter((e) => e.k === 'find').length });
  });

  // ── AI
  const guard = (c: Context<Env>, text: string) => {
    if (!aiOn()) throw new AiError('AI가 연결되어 있지 않아요.', 503);
    if (isCrisis(text)) throw new AiError('지금은 AI보다 사람이 필요해요. 109에 전화해 주세요.', 503);
    if (!agent.useAi(c.get('uid'))) throw new AiError('오늘 쓸 수 있는 AI를 다 썼어요. 내일 다시 도와드릴게요.', 429);
    return db.load(c.get('uid')).me;
  };
  me.post('/ai/capture', async (c) => {
    const b = z.object({ text: z.string().max(8000), images: z.array(z.object({ type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']), data: z.base64().max(7_000_000) })).max(3).default([]) }).parse(await c.req.json());
    return c.json({ items: cleanItems(await ai.capture(guard(c, b.text), now(c), b.text, b.images as Img[]), now(c)) });
  });
  me.post('/ai/breakdown', async (c) => {
    const b = z.object({ title: z.string().max(300), note: z.string().max(1000).optional(), why: z.string().max(100).optional(), done: z.array(z.string().max(100)).max(20).optional() }).parse(await c.req.json());
    return c.json({ broken: cleanBroken(await ai.breakdown(guard(c, b.title), now(c), b.title, b)) });
  });
  me.post('/ai/research', async (c) => {
    const b = z.object({ q: z.string().min(2).max(500) }).parse(await c.req.json());
    const raw = await ai.research(guard(c, b.q), now(c), b.q);
    return c.json({ answer: cleanAnswer(raw), findings: cleanFindings(raw, now(c), '웹 검색') });
  });
  me.post('/ai/draft', async (c) => {
    const b = z.object({ kind: z.string().max(60), about: z.string().max(1000) }).parse(await c.req.json());
    return c.json({ text: (await ai.draft(guard(c, b.about), now(c), b.kind, b.about)).slice(0, 4000) });
  });

  // ── 함께하기: 지금 같이 집중 중인 사람 수 (실제 접속만 센다)
  const room = new Map<string, number>();
  me.post('/with', async (c) => {
    const b = z.object({ on: z.boolean() }).parse(await c.req.json());
    if (b.on) room.set(c.get('uid'), Date.now());
    else room.delete(c.get('uid'));
    for (const [k, v] of room) if (Date.now() - v > 90_000) room.delete(k);
    return c.json({ n: room.size - (room.has(c.get('uid')) ? 1 : 0) });
  });

  // ── 기기 연결, 내보내기, 지우기
  me.post('/pair', (c) => {
    const code = String(randomInt(1e8)).padStart(8, '0');
    db.run('DELETE FROM pair WHERE uid=?', c.get('uid'));
    db.run('INSERT INTO pair VALUES(?,?,?)', hash(code), c.get('uid'), Date.now() + 600_000);
    return c.json({ code });
  });
  me.delete('/all', (c) => {
    const uid = c.get('uid');
    db.tx(() => {
      db.run("DELETE FROM kv WHERE k LIKE 'tok:%' AND v=?", uid);
      db.run('DELETE FROM user WHERE id=?', uid);
    });
    return c.json({ ok: 1 });
  });
  app.route('/api/me', me);
  app.all('/api/*', (c) => c.json({ error: '없는 주소예요.' }, 404));

  app.get('/cal/:f{.+\\.ics}', (c) => {
    const u = db.get<{ id: string }>('SELECT id FROM user WHERE feed=?', c.req.param('f').slice(0, -4));
    if (!u) return c.text('not found', 404);
    return c.body(writeIcs(db.load(u.id)), 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=600' });
  });
  return app;
}
