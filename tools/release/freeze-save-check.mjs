// Freezes what a released version accepts as a save, for packages/game-core/src/save/released-save.test.ts.
// Run once after a release: node tools/release/freeze-save-check.mjs v0.3.0
// Reads the sources out of the tag itself, so nothing has to be checked out.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const tag = process.argv[2] ?? ''
if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('Usage: node tools/release/freeze-save-check.mjs v<version>')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const { build } = createRequire(path.join(root, 'apps/desktop/package.json'))('esbuild')
const show = (file) => execFileSync('git', ['show', `${tag}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
const save = 'packages/game-core/src/save'
const fromTag = {
  name: 'from-tag',
  setup(on) {
    on.onResolve({ filter: /.*/ }, ({ path: wanted, importer }) => {
      if (wanted.startsWith('.')) return { path: path.posix.join(path.posix.dirname(importer || `${save}/entry.ts`), wanted), namespace: 'tag', sideEffects: false }
      if (wanted === '@ro-idle/game-data') return { path: 'packages/game-data/src/index.ts', namespace: 'tag', sideEffects: false }
      return { errors: [{ text: `the save check of ${tag} needs ${wanted}` }] }
    })
    on.onLoad({ filter: /.*/, namespace: 'tag' }, ({ path: file }) => ({ contents: show(file), loader: file.endsWith('.json') ? 'json' : 'ts' }))
  }
}
const result = await build({
  stdin: { contents: "export { shapeProblem } from './validate.ts'\nexport { CURRENT_SAVE_VERSION as saveVersion } from './migrate.ts'", loader: 'ts', sourcefile: `${save}/entry.ts` },
  bundle: true, write: false, format: 'esm', minify: true, target: 'es2022', charset: 'utf8', logOverride: { 'ignored-bare-import': 'silent' }, plugins: [fromTag]
})
const out = path.join(root, save, 'released-save-check.js')
fs.writeFileSync(out, `// Made by tools/release/freeze-save-check.mjs from ${tag}: the save check of that release, unchanged. Do not edit.\nexport const release = '${tag.slice(1)}'\n${result.outputFiles[0].text}`)
console.log(`${path.relative(root, out)}: ${fs.statSync(out).size} bytes from ${tag}`)
