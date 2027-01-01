import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Entity, State } from '../shared/types.ts';
import { apply, emptyState, merge } from '../shared/act.ts';
import type { Sent } from '../shared/nudge.ts';

export const tzOk = (t: unknown): boolean => {
  try {
    return typeof t === 'string' && !!new Intl.DateTimeFormat('en', { timeZone: t });
  } catch {
    return false;
  }
};

/** 저장소. 사용자 데이터는 전부 이 파일 하나에 있다 (백업 = 파일 복사). */
export class Db {
  db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS user(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, feed TEXT UNIQUE NOT NULL, tz TEXT NOT NULL, created INTEGER, seen INTEGER);
      CREATE TABLE IF NOT EXISTS ent(uid TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, id TEXT NOT NULL, rev INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY(uid, id));
      CREATE INDEX IF NOT EXISTS ent_rev ON ent(uid, rev);
      CREATE TABLE IF NOT EXISTS sub(uid TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, fail INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sent(uid TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, key TEXT, at TEXT, type TEXT, id TEXT, level INTEGER, PRIMARY KEY(uid, key));
      CREATE TABLE IF NOT EXISTS pair(code TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, exp INTEGER);
      CREATE TABLE IF NOT EXISTS usage(uid TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, day TEXT, n INTEGER, PRIMARY KEY(uid, day));
      CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
    `);
  }
  get<T>(sql: string, ...a: (string | number | null)[]): T | undefined {
    return this.db.prepare(sql).get(...a) as T | undefined;
  }
  all<T>(sql: string, ...a: (string | number | null)[]): T[] {
    return this.db.prepare(sql).all(...a) as T[];
  }
  run(sql: string, ...a: (string | number | null)[]): void {
    this.db.prepare(sql).run(...a);
  }
  tx<T>(f: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = f();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  kv(k: string): string | undefined {
    return this.get<{ v: string }>('SELECT v FROM kv WHERE k=?', k)?.v;
  }
  setKv(k: string, v: string): void {
    this.run('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v);
  }

  load(uid: string): State {
    const tz = this.get<{ tz: string }>('SELECT tz FROM user WHERE id=?', uid)?.tz ?? 'Asia/Seoul';
    return apply(emptyState(tz), this.all<{ json: string }>('SELECT json FROM ent WHERE uid=?', uid).map((r) => JSON.parse(r.json) as Entity));
  }
  /** 합쳐서 저장하고, 실제로 바뀐 것에만 새 번호를 준다 */
  save(uid: string, es: Entity[]): number {
    return this.tx(() => {
      let rev = this.rev(uid);
      for (const e of es) {
        const old = this.get<{ json: string }>('SELECT json FROM ent WHERE uid=? AND id=?', uid, e.id);
        const json = JSON.stringify(merge(old && (JSON.parse(old.json) as Entity), e));
        if (json === old?.json) continue;
        this.run('INSERT INTO ent VALUES(?,?,?,?) ON CONFLICT(uid,id) DO UPDATE SET rev=excluded.rev, json=excluded.json', uid, e.id, ++rev, json);
        if (e.k === 'me' && tzOk(e.tz)) this.run('UPDATE user SET tz=? WHERE id=?', e.tz, uid);
      }
      return rev;
    });
  }
  size(uid: string): number {
    return this.get<{ n: number | null }>('SELECT SUM(LENGTH(json)) n FROM ent WHERE uid=?', uid)?.n ?? 0;
  }
  rev(uid: string): number {
    return this.get<{ r: number | null }>('SELECT MAX(rev) r FROM ent WHERE uid=?', uid)?.r ?? 0;
  }
  since(uid: string, rev: number): Entity[] {
    return this.all<{ json: string }>('SELECT json FROM ent WHERE uid=? AND rev>? ORDER BY rev', uid, rev).map((r) => JSON.parse(r.json) as Entity);
  }
  sent(uid: string, since: string): Sent[] {
    return this.all<Sent>('SELECT key, at, type, id, level FROM sent WHERE uid=? AND at>=? ORDER BY at, rowid', uid, since).map((x) => ({ ...x, id: x.id ?? undefined, level: x.level ?? undefined }));
  }
}
