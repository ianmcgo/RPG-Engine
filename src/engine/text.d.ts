declare module '*.worker.js' { const s: string; export default s; }
/** The code, and what running it said about itself, worked out by build.mjs */
declare module '*.plugin.js' { const s: { code: string; meta: unknown }; export default s; }
declare module '*.md' { const s: string; export default s; }
