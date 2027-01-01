import type { Entity } from '../shared/types.ts';

/** 기기 저장소. IndexedDB가 막힌 환경에서는 localStorage, 그것도 안 되면 메모리만 쓴다. */
let db: IDBDatabase | null = null;
let mem: { ent: Map<string, Entity>; kv: Map<string, unknown> } | null = null;
const LS = 'haru.v1';

const wrap = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))));

export async function open(): Promise<{ ents: Entity[]; kv: Map<string, unknown> }> {
  try {
    const q = indexedDB.open('haru', 1);
    q.onupgradeneeded = () => {
      q.result.createObjectStore('ent', { keyPath: 'id' });
      q.result.createObjectStore('kv');
    };
    db = await Promise.race([wrap(q), new Promise<never>((_, no) => setTimeout(() => no(new Error('idb')), 4000))]);
    db.onversionchange = () => db?.close();
    const t = db.transaction(['ent', 'kv']);
    const [ents, ks, vs] = await Promise.all([wrap(t.objectStore('ent').getAll()) as Promise<Entity[]>, wrap(t.objectStore('kv').getAllKeys()), wrap(t.objectStore('kv').getAll())]);
    return { ents, kv: new Map(ks.map((k, i) => [String(k), vs[i]])) };
  } catch {
    db = null;
    mem = { ent: new Map(), kv: new Map() };
    try {
      const j = JSON.parse(localStorage.getItem(LS) ?? 'null') as { ent: Entity[]; kv: [string, unknown][] } | null;
      if (j) mem = { ent: new Map(j.ent.map((e) => [e.id, e])), kv: new Map(j.kv) };
    } catch {
      /* 저장할 곳이 없다: 이번 접속 동안만 기억한다 */
    }
    return { ents: [...mem.ent.values()], kv: new Map(mem.kv) };
  }
}
let timer = 0;
function flush() {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    try {
      localStorage.setItem(LS, JSON.stringify({ ent: [...mem!.ent.values()], kv: [...mem!.kv] }));
    } catch {
      /* 가득 찼거나 막힘 */
    }
  }, 200);
}
export function putEnts(es: Entity[]): void {
  if (db) {
    const st = db.transaction('ent', 'readwrite').objectStore('ent');
    for (const e of es) st.put(e);
  } else if (mem) {
    for (const e of es) mem.ent.set(e.id, e);
    flush();
  }
}
export function putKv(k: string, v: unknown): void {
  if (db) db.transaction('kv', 'readwrite').objectStore('kv').put(v, k);
  else if (mem) {
    mem.kv.set(k, v);
    flush();
  }
}
/** 적다 만 말. 실수로 닫거나 앱이 꺼져도 남는다 */
export function draft(t?: string): string {
  try {
    if (t === undefined) return localStorage.getItem('haru.draft') ?? '';
    if (t) localStorage.setItem('haru.draft', t);
    else localStorage.removeItem('haru.draft');
  } catch {
    /* 저장할 곳이 없다 */
  }
  return t ?? '';
}
export async function wipe(): Promise<void> {
  if (db) {
    const t = db.transaction(['ent', 'kv'], 'readwrite');
    await Promise.all([wrap(t.objectStore('ent').clear()), wrap(t.objectStore('kv').clear())]);
  }
  draft('');
  mem?.ent.clear();
  mem?.kv.clear();
  try {
    localStorage.removeItem(LS);
  } catch {
    /* 없음 */
  }
}
