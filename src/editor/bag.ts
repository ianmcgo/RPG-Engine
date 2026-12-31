import type { Project } from '../engine/project';
import { Bag, FULL_STACK, HEAVIEST, MOST_SPACES, MOST_WEIGHT, heft, tenth, tidyWeight } from '../engine/bag';
import { Party } from '../engine/party';
import { el } from './dom';

export interface BagHost { p(): Project; dlg: HTMLDialogElement; edit(fn: () => void, merge?: string): void; icon(n: number): HTMLElement; back(): void }

/** A few words on what fits, for the list of everything in the project. */
export const bagLine = (p: Project) => { const b = p.bag, all = [b?.spaces !== undefined && `${b.spaces} ${b.spaces === 1 ? 'space' : 'spaces'}`, b?.weight !== undefined && `a weight of ${b.weight}`].filter(Boolean); return all.length ? `The player can carry ${all.join(' and ')}.` : 'No limits: the player can carry everything.'; };

/** The box for what one of an item weighs */
export function weightBox(host: Pick<BagHost, 'p' | 'edit'>, id: number, done?: () => void) {
  const get = () => host.p().items.find(i => i.id === id), box = el('input', { type: 'number', min: '0', max: String(HEAVIEST), step: '0.1', inputMode: 'decimal', value: String(get()?.weight ?? 0) });
  box.oninput = () => { host.edit(() => { const i = get(), w = tidyWeight(box.value); if (i) if (w) i.weight = w; else delete i.weight; }, `item${id}w`); done?.(); };
  return box;
}

/** Where the size of the bag and the weight it can hold are set. Both are off until they are ticked. */
export function bagSheet(host: BagHost) {
  const { dlg } = host, p = host.p(), b = p.bag ?? {}, again = () => { const id = (document.activeElement as HTMLElement)?.id, top = dlg.scrollTop; bagSheet(host); dlg.scrollTop = top; if (id) document.getElementById(id)?.focus({ preventScroll: true }); };
  const help = (textContent: string) => el('p', { className: 'help flat', textContent });
  const put = (more: Bag, merge?: string) => host.edit(() => { const q = host.p(), next: Bag = { ...q.bag, ...more }; if (next.spaces === undefined) { delete next.spaces; delete next.stack; } if (next.weight === undefined) delete next.weight; if (Object.keys(next).length) q.bag = next; else delete q.bag; }, merge);
  const tick = (id: string, text: string, on: boolean, set: (on: boolean) => void) => { const i = el('input', { type: 'checkbox', id, checked: on }); i.onchange = () => { set(i.checked); again(); }; return el('label', { className: 'check' }, i, text); };
  const number = (key: keyof Bag, label: string, max: number, step = 1) => { const i = el('input', { type: 'number', id: 'bag-' + key, min: String(step), max: String(max), step: String(step), inputMode: step < 1 ? 'decimal' : 'numeric', value: String(b[key]) }); i.oninput = () => { const v = Number(i.value); if (i.value === '' || !Number.isFinite(v)) return; put({ [key]: Math.max(step, Math.min(max, step < 1 ? tenth(v) : Math.round(v))) }, 'bag' + key); show(); }; return el('label', {}, label, i); };
  const how = el('p', { className: 'help flat' }), start = el('p', { className: 'help flat', role: 'status' });
  /** What the player and whoever comes along from the start already carry */
  function show() {
    const stack = host.p().bag?.stack ?? FULL_STACK; how.textContent = `${stack === FULL_STACK ? 'Every kind of thing takes one space, however many there are.' : stack === 1 ? 'Every single thing takes a space of its own.' : `More than ${stack} of one thing take another space.`} What someone wears takes none.`;
    const q = host.p(), me = new Party(q).lead; if (!q.bag) return;
    const parts = [q.bag.spaces !== undefined && `${me.filled} of ${q.bag.spaces} spaces`, q.bag.weight !== undefined && `a weight of ${me.load} of ${q.bag.weight}`].filter(Boolean).join(' and '), over = me.filled > (me.limit('spaces') ?? Infinity) || me.load > (me.limit('weight') ?? Infinity);
    start.className = over ? 'bad' : 'help flat'; start.textContent = `The game starts with ${parts}${over ? '. That is too much, so the player has to leave something behind right away.' : ' used.'}`;
  }
  show(); const goods = p.items.filter(i => i.kind !== 'key');
  dlg.replaceChildren(el('div', { className: 'sheet' }, el('h2', { textContent: 'Bag' }),
    help('The whole party shares one bag. Without limits it holds up to 99 of everything.'),
    tick('bag-size', 'Limit the size', b.spaces !== undefined, on => put({ spaces: on ? 20 : undefined, stack: FULL_STACK })),
    ...(b.spaces === undefined ? [] : [el('div', { className: 'row' }, number('spaces', 'Spaces', MOST_SPACES), number('stack', 'Same items per space', FULL_STACK)), how]),
    tick('bag-heavy', 'Limit the weight', b.weight !== undefined, on => { host.edit(() => { const q = host.p(); q.bag = { ...q.bag, weight: on ? 50 : undefined }; if (!on) { delete q.bag.weight; if (!Object.keys(q.bag).length) delete q.bag; } else if (!q.items.some(i => i.weight)) for (const i of q.items) if (heft(i)) i.weight = heft(i); }); }),
    ...(b.weight === undefined ? [] : [number('weight', 'The most the party can carry', MOST_WEIGHT, .1), help('What everyone wears counts too. Weights are kept when this is switched off.'),
      el('h3', { textContent: 'What one weighs' }), ...(goods.length ? goods.map(i => { const w = weightBox(host, i.id, show); w.id = 'weight-' + i.id; w.setAttribute('aria-label', `What one ${i.name} weighs`); return el('div', { className: 'start' }, host.icon(i.icon), el('span', { textContent: i.name }), w); }) : [help('There are no items that could weigh anything yet.')])]),
    ...(p.bag ? [start, help('Key items take no space and weigh nothing. When something doesn’t fit, the player gets it anyway and then has to pick what to leave behind. An event can look first with the check “Has room for”, and the step “Change bag size” makes the bag bigger or smaller during the game.')] : []),
    el('div', { className: 'end' }, el('button', { type: 'button', className: 'go', textContent: 'Done', onclick: host.back }))));
}
