import { keep } from '../engine/keep';
import { Project, load, save } from '../engine/project';
/** Keeps the open project in this browser. The name stays as it is, or everybody's work would seem to be gone. */
const all = keep('tile-rpg-maker', 'projects');
/** GIFs, videos and pictures are big and never change, so each is written once, beside the project. Their keys, by content. */
const keys = new Map<string, string>(), written = new Set<string>();
let last: Promise<unknown> = Promise.resolve();
async function write(p: Project) {
  const files = [...p.films, ...p.pics], away = <T extends { data: string }>(list: T[]) => list.map(f => ({ ...f, data: `kept:${keys.get(f.data)}` }));
  for (const f of files) if (!written.has(f.data)) { let k = keys.get(f.data); if (!k) keys.set(f.data, k = crypto.getRandomValues(new Uint32Array(3)).join('-')); if (!await all.put(`film-${k}`, f.data)) return false; written.add(f.data); }
  const used = new Set(files.map(f => f.data)); if (!await all.put('current', save({ ...p, films: away(p.films), pics: away(p.pics) }))) return false;
  // Files go only after the text that named them is gone. Undo brings the text back, and then they are written again.
  for (const d of [...written]) if (!used.has(d)) { written.delete(d); await all.drop(`film-${keys.get(d)}`); }
  return true;
}
export const store = {
  /** One at a time, so that an older state never lands on top of a newer one. */
  put: (p: () => Project): Promise<boolean> => { const mine = last.then(() => write(p())); last = mine.catch(() => { /* told by whoever asked */ }); return mine; },
  async get() {
    const text = await all.get<string>('current'); if (!text) return null; const films = new Map<string, string>();
    for (const [, k] of text.matchAll(/"kept:([\d-]+)"/g)) { const d = await all.get<string>(`film-${k}`); if (typeof d === 'string') { films.set(k, d); keys.set(d, k); written.add(d); } }
    return load(text, films);
  },
  saves: all.saves,
};
