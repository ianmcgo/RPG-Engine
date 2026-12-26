import guide from '../plugins/guide.md';
import weather from '../plugins/weather.plugin.js';
import daynight from '../plugins/daynight.plugin.js';
import quests from '../plugins/quests.plugin.js';
import countdown from '../plugins/countdown.plugin.js';
import feelings from '../plugins/feelings.plugin.js';
import status from '../plugins/status.plugin.js';
import minimap from '../plugins/minimap.plugin.js';
import mapnames from '../plugins/mapnames.plugin.js';
import nametags from '../plugins/nametags.plugin.js';
import run from '../plugins/run.plugin.js';
import follower from '../plugins/follower.plugin.js';
import fishing from '../plugins/fishing.plugin.js';
import films from '../plugins/films.plugin.js';
import { readMeta, Meta, Plugin } from '../engine/plugins';
import { LOOKS } from '../starter/art';

/** The plugins that come with the app. They are only copied into a project once somebody uses them. */
export const BUILTIN: { code: string; meta: Meta; from: string }[] = [weather, daynight, quests, countdown, feelings, status, minimap, mapnames, nametags, run, follower, fishing, films].map(b => { const meta = readMeta(b.meta); return { code: b.code, meta, from: `Came with the app: ${meta.name}` }; });
/** Which built-in one this is, also after somebody changed its code. -1 for one of their own. */
export const builtinOf = (g: Plugin) => BUILTIN.findIndex(b => g.asked === b.from || g.asked.startsWith(b.from + '\n'));
export const changed = (g: Plugin) => { const b = BUILTIN[builtinOf(g)]; return !!b && g.code !== b.code; };
/** Built-in plugins in older projects get the newest code, unless somebody changed theirs. */
export const renew = (list: Plugin[]) => list.map(g => { const b = BUILTIN.find(b => b.from === g.asked); if (!b || b.code === g.code) return g; const { fault, ...rest } = g; return { ...rest, code: b.code, meta: b.meta }; });

/** Everything somebody needs to write a plugin. */
export const fullGuide = () => guide.replace('{{LOOKS}}', LOOKS.map((l, i) => `${i} ${l.name}`).join(', ')) + '\n\n# Working examples\n\n' + [daynight, fishing, follower].map(b => '```js\n' + b.code.trim() + '\n```').join('\n\n') + '\n';
/** The code in a text, with or without a code block around it. */
export const codeIn = (text: string) => { const blocks = [...text.matchAll(/```(?:js|javascript)?\s*\n([\s\S]*?)```/g)].map(m => m[1]); return (blocks.sort((a, b) => b.length - a.length)[0] ?? text).trim(); };
