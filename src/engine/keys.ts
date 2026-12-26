/** Arrow keys for boxes made of a column of commands and a body: goes to the nearest button that way, so rows, columns and the strip on phones all work. */
export function roam(e: KeyboardEvent, k: string, root: HTMLElement, cmds: HTMLElement, body: HTMLElement, moved: () => void) {
  e.preventDefault();
  const at = document.activeElement as HTMLElement, inBody = body.contains(at), all = [...(inBody ? body : cmds).querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  if (!all.length || !root.contains(at)) { (cmds.querySelector<HTMLElement>('.on') ?? cmds.querySelector('button'))?.focus(); return; }
  const pool = [...cmds.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'), ...body.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], r = at.getBoundingClientRect(), up = k === 'ArrowUp' || k === 'ArrowDown', way = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1;
  const mid = (q: DOMRect) => [q.left + q.width / 2, q.top + q.height / 2], [x, y] = mid(r); let best: HTMLElement | null = null, far = 1e9;
  for (const b of pool) { if (b === at) continue; const q = b.getBoundingClientRect(), [bx, by] = mid(q), ahead = (up ? (way > 0 ? q.top - r.bottom : r.top - q.bottom) : (way > 0 ? q.left - r.right : r.left - q.right)); if (ahead < -4) continue; const across = up ? Math.max(0, Math.max(q.left, r.left) - Math.min(q.right, r.right)) : Math.max(0, Math.max(q.top, r.top) - Math.min(q.bottom, r.bottom)), d = ahead + across * 3 + Math.abs(up ? bx - x : by - y) * 0.1; if (up && across > 0 && cmds.contains(b) !== cmds.contains(at)) continue; if (d < far) { far = d; best = b; } }
  // From the last to the first, within the same list.
  if (!best && up) best = way > 0 ? all[0] : all[all.length - 1];
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); moved(); }
}
