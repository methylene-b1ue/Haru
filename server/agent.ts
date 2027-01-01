import type { Entity, LT, State } from '../shared/types.ts';
import { addDays, dayOf, lifeDay, nowIn } from '../shared/time.ts';
import { apply } from '../shared/act.ts';
import { housekeeping } from '../shared/remote.ts';
import { tick, type Nudge } from '../shared/nudge.ts';
import type { Db } from './db.ts';
import { send, type Sub, type Vapid } from './push.ts';
import { check, watchDue } from './watch.ts';

const oops = (e: unknown) => console.error('[agent]', e instanceof Error ? e.message : e);

/** 사용자가 앱을 열지 않아도 도는 쪽. 매분 모든 사용자를 한 바퀴 본다. */
export class Agent {
  db: Db;
  vapid: Vapid;
  limit: number;
  private busy = false;
  private checking = new Set<string>();
  private kept = new Map<string, string>();
  private swept = '';
  constructor(db: Db, vapid: Vapid, aiDaily: number) {
    this.db = db;
    this.vapid = vapid;
    this.limit = aiDaily;
  }

  /** 하루 AI 사용량. 허용되면 1을 쓴다 */
  useAi(uid: string): boolean {
    const day = new Date().toISOString().slice(0, 10);
    const n = this.db.get<{ n: number }>('SELECT n FROM usage WHERE uid=? AND day=?', uid, day)?.n ?? 0;
    if (n >= this.limit) return false;
    this.db.run('INSERT INTO usage VALUES(?,?,1) ON CONFLICT(uid,day) DO UPDATE SET n=n+1', uid, day);
    return true;
  }

  async round(ms = Date.now()): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const us = this.db.all<{ id: string; tz: string }>('SELECT id, tz FROM user WHERE seen > ?', ms - 60 * 864e5);
      for (let i = 0; i < us.length; i += 20) await Promise.all(us.slice(i, i + 20).map(async (u) => {
        // 한 사람의 문제가 다른 사람의 알림을 막지 않게 따로 받는다
        try {
          await this.user(u.id, nowIn(u.tz, ms));
        } catch (e) {
          oops(e);
        }
      }));
      this.db.run('DELETE FROM pair WHERE exp < ?', ms);
      if (this.swept !== dayOf(nowIn('UTC', ms))) {
        this.swept = dayOf(nowIn('UTC', ms));
        this.db.run('DELETE FROM sent WHERE at < ?', addDays(this.swept, -90));
        this.db.run('DELETE FROM usage WHERE day < ?', addDays(this.swept, -90));
      }
    } finally {
      this.busy = false;
    }
  }

  async user(uid: string, now: LT): Promise<Nudge[]> {
    let s: State = this.db.load(uid);
    const day = lifeDay(now, s.me);
    if (this.kept.get(uid) !== day) {
      const es = housekeeping(s, now);
      if (es.length) {
        this.db.save(uid, es);
        s = apply(s, es);
      }
      this.kept.set(uid, day);
    }
    for (const w of s.watches) if (watchDue(w, now)) void this.look(uid, w.id, now).catch(oops);
    const sent = this.db.sent(uid, addDays(dayOf(now), -75));
    const ns = tick(s, sent, now);
    if (!ns.length) return [];
    const subs = this.db.all<Sub>('SELECT endpoint, p256dh, auth FROM sub WHERE uid=?', uid);
    if (!subs.length) return [];
    for (const n of ns) {
      this.db.run('INSERT OR IGNORE INTO sent VALUES(?,?,?,?,?,?)', uid, n.key, now, n.type, n.id ?? null, n.level ?? null);
      // 푸시 서버가 잠깐 안 되면 다음 분에 다시 보낸다 (말 걸 시간이 지나면 그만둔다)
      if (!(await this.push(subs, n)) && this.db.get('SELECT 1 FROM sub WHERE uid=?', uid)) this.db.run('DELETE FROM sent WHERE uid=? AND key=?', uid, n.key);
    }
    return ns;
  }

  async push(subs: Sub[], n: Nudge): Promise<number> {
    const urgent = ['event', 'med', 'due', 'focus'].includes(n.type);
    const rs = await Promise.all(
      subs.map(async (x) => {
        const r = await send(this.vapid, x, { title: n.title, body: n.body, acts: n.acts, id: n.id, type: n.type, go: n.go, tag: n.type === 'start' ? 'start' : n.key }, { ttl: urgent ? 900 : 1800, urgent });
        if (r === 'gone') this.db.run('DELETE FROM sub WHERE endpoint=?', x.endpoint);
        return r === 'ok' ? 1 : 0;
      }),
    );
    return rs.reduce((a: number, b) => a + b, 0);
  }

  /** 지켜보는 곳 하나 확인. 같은 곳을 동시에 두 번 보지 않는다 */
  async look(uid: string, id: string, now: LT): Promise<Entity[]> {
    const key = uid + id;
    if (this.checking.has(key)) return [];
    this.checking.add(key);
    try {
      const s = this.db.load(uid);
      const w = s.watches.find((x) => x.id === id && !x.del);
      if (!w) return [];
      const es = await check(s, w, now, () => this.useAi(uid));
      // 확인하는 동안 사용자가 지웠으면 되살리지 않는다
      if (!this.db.load(uid).watches.some((x) => x.id === id && !x.del)) return [];
      this.db.save(uid, es);
      return es;
    } finally {
      this.checking.delete(key);
    }
  }
}
