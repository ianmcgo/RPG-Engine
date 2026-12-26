/** Keeps the open project in this browser. Everything degrades to "not kept" if storage is blocked. */
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('tile-rpg-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('projects'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => { const d = await db(); try { return await new Promise<T>((ok, no) => { const t = d.transaction('projects', mode), r = fn(t.objectStore('projects')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
export const store = {
  async put(text: string) { try { await run('readwrite', s => s.put(text, 'current')); return true; } catch { return false; } },
  /** Saved games, by project and slot */
  async putGame(key: string, slot: number, v: unknown) { try { await run('readwrite', s => s.put(v, `game-${key}-${slot}`)); return true; } catch { return false; } },
  async getGame<T>(key: string, slot: number): Promise<T | null> { try { return await run('readonly', s => s.get(`game-${key}-${slot}`)) ?? null; } catch { return null; } },
  async get(): Promise<string | undefined> { try { return await run('readonly', s => s.get('current')); } catch { return undefined; } },
};
