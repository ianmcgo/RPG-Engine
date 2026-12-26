import { keep } from '../engine/keep';
/** Keeps the open project in this browser. The name stays as it is, or everybody's work would seem to be gone. */
const all = keep('tile-rpg-maker', 'projects');
export const store = { put: (text: string) => all.put('current', text), get: () => all.get<string>('current'), saves: all.saves };
