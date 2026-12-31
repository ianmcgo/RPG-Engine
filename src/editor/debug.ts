import type { Game } from '../engine/play';
import { STEPS, Step, Option } from '../engine/steps';
import { cross } from '../engine/cross';
import { el } from './dom';

/** Watches a running game: what is on, what is running, and one step at a time. */
export function debugPanel(root: HTMLElement, game: () => Game | null) {
  let timer = 0, open = false, drawn = '';
  const body = el('div', { className: 'panel', hidden: true }), toggle = el('button', { type: 'button', className: 'soft', textContent: 'Debug', 'aria-expanded': false, onclick: () => flip() });
  function flip() { open = !open; body.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); drawn = ''; tick(); }
  const pause = el('button', { type: 'button', className: 'soft', onclick: () => { const g = game()!; g.paused = !g.paused; tick(); } }), next = el('button', { type: 'button', className: 'soft', textContent: 'Do next step', onclick: () => { game()!.stepOnce(); } });
  const ghost = el('input', { type: 'checkbox', onchange: () => { game()!.ghost = ghost.checked; } });
  const running = el('div', { className: 'running' }), vars = el('div', { className: 'vars' }), log = el('ol', { className: 'log' });
  body.append(el('div', { className: 'head' }, el('b', { textContent: 'Debug' }), cross(flip)), el('div', { className: 'row' }, pause, next), el('label', { className: 'check' }, ghost, 'Walk through walls'), running, vars, log); root.append(toggle, body);
  // Give the keys back to the game after a click, or Enter would press the button again.
  root.addEventListener('click', e => { if (e.detail) (e.target as HTMLElement).closest('button')?.blur(); });
  /** A step in a few words. */
  const line = (s: Step) => { const v = s.text ?? s.name ?? s.path ?? ''; return `${STEPS[s.do]?.label ?? s.do}${v ? `: ${String(v).slice(0, 34)}` : ''}`; };
  function list(steps: Step[], at: Step | null, deep = 0): HTMLElement[] {
    return steps.flatMap(s => [el('div', { className: s === at ? 'at' : '', style: `padding-left:${6 + deep * 12}px`, textContent: line(s) }), ...(STEPS[s.do]?.fields ?? []).flatMap(f => f.kind === 'steps' ? list(s[f.key] as Step[], at, deep + 1) : f.kind === 'options' ? (s[f.key] as Option[]).flatMap(o => list(o.steps, at, deep + 1)) : [])]);
  }
  function tick() {
    const g = game(); if (!g || !open) return;
    pause.textContent = g.paused ? 'Carry on' : 'Pause'; next.disabled = !g.paused || !g.current;
    const c = g.current, now = JSON.stringify([c?.event.id, c?.step, [...g.switches], [...g.numbers], g.log.length, g.log.at(-1), g.paused, g.where.map]); if (now === drawn) return; drawn = now;
    running.replaceChildren(...(c ? [el('b', { textContent: c.event.name }), ...list(c.event.steps, c.step)] : [el('span', { textContent: g.paused ? 'Paused. Nothing is running.' : 'Nothing is running.' })]));
    running.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
    if (!vars.contains(document.activeElement) || document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'checkbox') vars.replaceChildren(
      ...[...g.switches].map(([n, on]) => { const i = el('input', { type: 'checkbox', checked: on }); i.onchange = () => g.setSwitch(n, i.checked); return el('label', { className: 'check' }, i, n); }),
      ...[...g.numbers].map(([n, v]) => { const i = el('input', { type: 'number', value: String(v) }); i.onchange = () => g.setNumber(n, Number(i.value) || 0); return el('label', { className: 'num' }, n, i); }));
    log.replaceChildren(...g.log.slice(-8).map(t => el('li', { textContent: t }))); log.scrollTop = 1e6;
  }
  return {
    start() { drawn = ''; ghost.checked = false; clearInterval(timer); timer = window.setInterval(tick, 100); tick(); },
    stop() { clearInterval(timer); },
  };
}
