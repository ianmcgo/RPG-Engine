/** The X in the top right corner of everything that pops up. The stylesheet draws it. */
export function cross(shut: () => void, label = 'Close') {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'shut'; b.title = label; b.setAttribute('aria-label', label); b.onclick = shut; return b;
}
