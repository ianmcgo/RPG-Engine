import type { Project } from './project';

/** A switch or a number that the person set up. Events may also use names that are not in the list: those start as off and 0. */
export type Variable = { name: string; /** A note for the author, never shown in the game */ about: string } & ({ kind: 'switch'; start: boolean } | { kind: 'number'; start: number });
export type VarKind = Variable['kind'];
export const BIG = 1e9;

export function tidyVars(raw: unknown): Variable[] {
  const out: Variable[] = [];
  for (const v of (Array.isArray(raw) ? raw : []) as Record<string, unknown>[]) {
    if (!v || typeof v.name !== 'string' || !v.name || out.some(o => o.kind === v.kind && o.name === v.name)) continue;
    const both = { name: v.name, about: typeof v.about === 'string' ? v.about.slice(0, 200) : '' };
    if (v.kind === 'switch') out.push({ kind: 'switch', ...both, start: v.start === true });
    if (v.kind === 'number') out.push({ kind: 'number', ...both, start: Number.isFinite(v.start) ? Math.max(-BIG, Math.min(BIG, v.start as number)) : 0 });
  }
  return out;
}
/** What a new game begins with. */
export const starts = (p: Project) => ({
  switches: p.vars.flatMap((v): [string, boolean][] => v.kind === 'switch' ? [[v.name, v.start]] : []),
  numbers: p.vars.flatMap((v): [string, number][] => v.kind === 'number' ? [[v.name, v.start]] : []),
});
