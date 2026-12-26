/** Pictures that the person added. A look or an icon from this number up means the picture with that number, counted from here. */
export const OWN = 1_000_000;
export interface Pic {
  id: number; name: string;
  /** data: URL */
  data: string;
  /** How many squares tall it stands on a map */
  tall: number;
  /** A walking sheet: this many steps across, and four rows for down, left, right and up. Left out, it is one picture. */
  walk?: 3 | 4;
}
export const TALL = [.25, 12] as const;
export const tidyPics = (d: unknown): Pic[] => {
  const seen = new Set<number>();
  return (Array.isArray(d) ? d : []).filter(q => q && Number.isInteger(q.id) && q.id > 0 && !seen.has(q.id) && typeof q.data === 'string' && q.data.startsWith('data:image/') && seen.add(q.id)).map(q => ({
    id: q.id, name: String(q.name ?? 'Picture').slice(0, 40), data: q.data, tall: Math.max(TALL[0], Math.min(TALL[1], Number(q.tall) || 1)), ...(q.walk === 3 || q.walk === 4 ? { walk: q.walk } : {}),
  }));
};
/** The part of an image that isn't empty, looked for in cells of `w` by `h` that are laid over each other, so that a walking sheet keeps its feet in one place. */
export function filled(d: { data: Uint8ClampedArray; width: number; height: number }, w = d.width, h = d.height): [number, number, number, number] {
  let l = w, t = h, r = -1, b = -1;
  for (let y = 0; y < Math.floor(d.height / h) * h; y++) for (let x = 0; x < Math.floor(d.width / w) * w; x++) if (d.data[(y * d.width + x) * 4 + 3] > 8) { const a = x % w, e = y % h; if (a < l) l = a; if (a > r) r = a; if (e < t) t = e; if (e > b) b = e; }
  return r < 0 ? [0, 0, w, h] : [l, t, r - l + 1, b - t + 1];
}
