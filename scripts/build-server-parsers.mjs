// Rebuilds api/rollercoin/_eventParsers.js: the admin page's event readers (src/lib/rcRace.ts, rcEvents.ts,
// rcVoting.ts, rcRecipes.ts) bundled into one file the server can run (the collector saves events with them).
// Run after changing those files:  npx -y esbuild@0.24 --version >/dev/null && node scripts/build-server-parsers.mjs
import { build } from 'esbuild'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'rt-parsers-'))
const entry = path.join(dir, 'entry.ts'), shim = path.join(dir, 'utils-shim.ts')
const src = path.resolve('src/lib')
writeFileSync(entry, [
  `export { parseRace } from ${JSON.stringify(path.join(src, 'rcRace'))}`,
  `export { parseProgression } from ${JSON.stringify(path.join(src, 'rcEvents'))}`,
  `export { parseVotingEvent, mergeVoting } from ${JSON.stringify(path.join(src, 'rcVoting'))}`,
  `export { parseRecipes, sameRecipe } from ${JSON.stringify(path.join(src, 'rcRecipes'))}`,
].join('\n'))
// the one helper they use from src/lib/utils (that file needs Vite)
writeFileSync(shim, `export function formatHashrate(gh: number): string {
  if (!gh || gh <= 0) return '0 Gh/s'
  if (gh >= 1e15) return \`\${(gh / 1e15).toFixed(3)} Yh/s\`
  if (gh >= 1e12) return \`\${(gh / 1e12).toFixed(3)} Zh/s\`
  if (gh >= 1e9) return \`\${(gh / 1e9).toFixed(3)} Eh/s\`
  if (gh >= 1e6) return \`\${(gh / 1e6).toFixed(3)} Ph/s\`
  if (gh >= 1e3) return \`\${(gh / 1e3).toFixed(3)} Th/s\`
  return \`\${Number(gh.toFixed(3)).toLocaleString()} Gh/s\`
}`)
await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', target: 'es2022',
  outfile: 'api/rollercoin/_eventParsers.js', legalComments: 'none',
  banner: { js: '// GENERATED from src/lib/rcRace.ts, rcEvents.ts, rcVoting.ts, rcRecipes.ts by scripts/build-server-parsers.mjs: do not edit; rebuild after changing those.\n/* eslint-disable */' },
  plugins: [{ name: 'utils-shim', setup(b) { b.onResolve({ filter: /\/utils$/ }, () => ({ path: shim })) } }],
})
console.log('api/rollercoin/_eventParsers.js rebuilt')
