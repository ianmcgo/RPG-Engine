import type { Saved } from './play';
/** A small store in the browser. Everything degrades to "not kept" if storage is blocked. */
export function keep(name: string, box: string) {
  const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore(box); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => { const d = await db(); try { return await new Promise<T>((ok, no) => { const t = d.transaction(box, mode), r = fn(t.objectStore(box)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  const put = async (key: string, v: unknown) => { try { await run('readwrite', s => s.put(v, key)); return true; } catch { return false; } };
  const get = async <T>(key: string): Promise<T | undefined> => { try { return await run('readonly', s => s.get(key)); } catch { return undefined; } };
  const drop = async (key: string) => { try { await run('readwrite', s => s.delete(key)); } catch { /* it stays, and does no harm */ } };
  return { put, get, drop, /** Saved games, by project and slot */ saves: { put: (key: string, slot: number, v: Saved) => put(`game-${key}-${slot}`, v), get: async (key: string, slot: number) => await get<Saved>(`game-${key}-${slot}`) ?? null } };
}
