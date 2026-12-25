// Freezes what a released version accepts as a save, for packages/game-core/src/save/released-save.test.ts.
// Run once after a release: node tools/release/freeze-save-check.mjs v0.3.0
// Reads the sources out of the tag itself, so nothing has to be checked out.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { isMainModule, root } from './shared.mjs'

const save = 'packages/game-core/src/save'

/** The save check and everything it uses as one script. `read` gives the source of a file, named from the repo root. */
export async function bundleSaveCheck(read) {
  const { build } = createRequire(path.join(root, 'apps/desktop/package.json'))('esbuild')
  const sources = {
    name: 'sources',
    setup(on) {
      on.onResolve({ filter: /.*/ }, ({ path: wanted, importer }) => {
        if (wanted.startsWith('.')) return { path: path.posix.join(path.posix.dirname(importer || `${save}/entry.ts`), wanted), namespace: 'source', sideEffects: false }
        if (wanted === '@ro-idle/game-data') return { path: 'packages/game-data/src/index.ts', namespace: 'source', sideEffects: false }
        return { errors: [{ text: `the save check needs ${wanted}` }] }
      })
      on.onLoad({ filter: /.*/, namespace: 'source' }, ({ path: file }) => ({ contents: read(file), loader: file.endsWith('.json') ? 'json' : 'ts' }))
    }
  }
  const result = await build({
    stdin: { contents: "export { shapeProblem } from './validate.ts'\nexport { CURRENT_SAVE_VERSION as saveVersion } from './migrate.ts'", loader: 'ts', sourcefile: `${save}/entry.ts` },
    bundle: true, write: false, format: 'esm', minify: true, target: 'es2022', charset: 'utf8', logOverride: { 'ignored-bare-import': 'silent' }, plugins: [sources]
  })
  return result.outputFiles[0].text
}

if (isMainModule(import.meta.url)) {
  const tag = process.argv[2] ?? ''
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('Usage: node tools/release/freeze-save-check.mjs v<version>')
  const code = await bundleSaveCheck((file) => execFileSync('git', ['show', `${tag}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }))
  const out = path.join(root, save, 'released-save-check.js')
  fs.writeFileSync(out, `// Made by tools/release/freeze-save-check.mjs from ${tag}: the save check of that release, unchanged. Do not edit.\nexport const release = '${tag.slice(1)}'\n${code}`)
  console.log(`${path.relative(root, out)}: ${fs.statSync(out).size} bytes from ${tag}`)
}
