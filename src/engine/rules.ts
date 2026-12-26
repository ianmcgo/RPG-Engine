/** What the in-game menu shows, and where the player can save. */
export interface MenuRules { /** Pages and parts of the side panel that are left out */ hide: string[]; /** `maps`: only on maps with `saves`. `events`: only with the Save step. */ save: 'any' | 'maps' | 'events' | 'none' }
/** Pages that can be left out. Saving has its own rule. */
export const PAGES: [string, string][] = [['items', 'Items'], ['equip', 'Equip'], ['status', 'Status'], ['party', 'Party'], ['settings', 'Settings']];
/** The panel beside them as a whole is `panel`, and these are its parts. */
export const PARTS: [string, string][] = [['who', 'Picture and name'], ['level', 'Level'], ['hp', 'HP'], ['mp', 'MP'], ['money', 'Money'], ['place', 'Place'], ['time', 'Time played']];
export const SAVING: [MenuRules['save'], string][] = [['any', 'Anywhere, from the menu'], ['maps', 'From the menu, but only on maps I pick'], ['events', 'Only when an event opens the save screen'], ['none', 'Never']];
export const newRules = (): MenuRules => ({ hide: [], save: 'any' });
/** Files from before there was a choice keep the whole menu, and saving everywhere. */
export function tidyRules(d: unknown): MenuRules {
  const r = (d ?? {}) as Partial<MenuRules>, known = ['panel', ...PAGES.map(q => q[0]), ...PARTS.map(q => q[0])];
  return { hide: Array.isArray(r.hide) ? known.filter(k => r.hide!.includes(k)) : [], save: SAVING.find(q => q[0] === r.save)?.[0] ?? 'any' };
}
