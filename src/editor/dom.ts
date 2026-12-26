export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.includes('-') || k === 'list' ? e.setAttribute(k, String(v)) : ((e as unknown as Record<string, unknown>)[k] = v);
  e.append(...kids); return e;
};
export const icon = (d: string, size = 24) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const iconButton = (label: string, d: string, onclick: () => void, className = 'icon') => { const b = el('button', { type: 'button', className, title: label, 'aria-label': label, onclick }); b.innerHTML = icon(d, 20); return b; };
