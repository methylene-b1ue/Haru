import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { Db } from './db.ts';
import { Agent } from './agent.ts';
import { makeApp } from './app.ts';
import { aiOn, MODEL } from './ai.ts';
import { newVapid } from './push.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

export async function start(port = +(process.env.PORT ?? 8787), file = process.env.HARU_DB ?? 'data/haru.db') {
  const db = new Db(file);
  // 알림 열쇠: 환경변수가 없으면 한 번 만들어 DB에 보관한다
  let pub = process.env.VAPID_PUBLIC_KEY ?? db.kv('vapid.pub');
  let priv = process.env.VAPID_PRIVATE_KEY ?? db.kv('vapid.priv');
  if (!pub || !priv) {
    ({ pub, priv } = await newVapid());
    db.setKv('vapid.pub', pub);
    db.setKv('vapid.priv', priv);
  }
  const agent = new Agent(db, { pub, priv, subject: process.env.VAPID_SUBJECT ?? 'https://github.com/methylene-b1ue/haru' }, +(process.env.HARU_AI_DAILY ?? 60));
  const app = makeApp(db, agent, { invite: process.env.HARU_INVITE || undefined });

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Permissions-Policy', 'geolocation=(), camera=(self), microphone=(self)');
    c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (c.req.path.startsWith('/assets/') && c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable');
    else if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-cache');
  });
  app.use('*', serveStatic({ root: './dist' }));
  app.get('/assets/*', (c) => c.text('not found', 404, { 'Cache-Control': 'no-store' }));
  app.get('*', (c) => (existsSync('dist/index.html') ? c.html(readFileSync('dist/index.html', 'utf8')) : c.text('먼저 npm run build 를 실행해 주세요.', 503)));

  const server = serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? '0.0.0.0' });
  const timer = setInterval(() => void agent.round(), 60_000);
  void agent.round();
  console.log(`하루 서버 http://localhost:${port} · AI ${aiOn() ? MODEL : '꺼짐(내장 엔진)'}`);
  const stop = () => {
    clearInterval(timer);
    server.close();
    db.db.close();
  };
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => (stop(), process.exit(0)));
  return { app, db, agent, stop };
}
if (import.meta.main) await start();
