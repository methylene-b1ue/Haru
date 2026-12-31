import type { State } from './types'

/** 기기 안 저장소. 서비스 워커도 읽을 수 있도록 IndexedDB를 쓴다(알림 문구를 서버로 보내지 않기 위해). */
let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((ok, no) => {
    const r = indexedDB.open('haru', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  }))
}
export async function idbGet(k: string): Promise<unknown> {
  const d = await open()
  return new Promise((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
}
export async function idbSet(k: string, v: unknown): Promise<void> {
  try {
    const d = await open()
    await new Promise<void>((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error) })
  } catch { /* localStorage 사본이 남아 있다 */ }
}

/** 기기 밖 저장소가 있는 환경(예: 비공개 아티팩트)에서만 끼워 넣는다. 기본은 없음. */
export interface Remote { load(): Promise<unknown>; save(s: State): Promise<void> }
let remote: Remote | null = null
export const setRemote = (r: Remote | null) => { remote = r }
export const getRemote = () => remote
