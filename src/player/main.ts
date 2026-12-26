import { load } from '../engine/project';
import { Art } from '../engine/render';
import { gameShell } from '../engine/shell';
import { syncSteps } from '../engine/plugins';
import { audio } from '../engine/audio';
import { keep } from '../engine/keep';

/** A finished game, on its own. Its project is in the page beside this code, and nothing is loaded from anywhere else. */
const $ = (id: string) => document.getElementById(id)!;
(async () => {
  const start = $('start') as HTMLButtonElement, say = start.querySelector('span')!;
  try {
    const p = load($('project').textContent!), art = new Art(); syncSteps(p); await art.all(p);
    const icon = document.createElement('canvas'); icon.width = icon.height = 32; const c = icon.getContext('2d')!; c.imageSmoothingEnabled = false; art.person(c, p.hero.look, 'down', 1, 0, 14, 16); const link = document.createElement('link'); link.rel = 'icon'; link.href = icon.toDataURL(); document.head.append(link);
    let on = false; const shell = gameShell({ early: () => !on, p: () => p, art, saves: keep('tile-rpg-games', 'saves').saves, fault: id => `${p.plugins.find(g => g.id === id)?.meta.name ?? 'Something'} stopped working. You can play on.` });
    // Browsers keep a page silent until it has been touched, so the title waits for that and then has its music.
    const go = () => { start.remove(); shell.title(); };
    addEventListener('keydown', e => { if (on) { shell.key(e); return; } if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || /^F\d/.test(e.key)) return; e.preventDefault(); on = true; go(); });
    start.onclick = () => { on = true; go(); }; await document.fonts?.ready; say.textContent = matchMedia('(pointer:coarse)').matches ? 'Tap to start' : 'Press any key'; start.disabled = false; start.focus();
    if (audio().ctx.state === 'running') { on = true; go(); }
  } catch (e) { say.textContent = `This game could not start. ${(e as Error).message}`; }
})();
