// Bundles the Electron shell:
// - src/main.ts    -> dist/main.js     (ESM; Electron 45 loads an ES module main from a "type": "module" package)
// - src/preload.ts -> dist/preload.js  (ONE CommonJS file: a sandboxed preload can only `require` Electron
//                                       built-ins, never ES modules or other local files)
// `electron` stays external in both. Usage: node scripts/build.mjs [--outdir=<folder>]   (default: dist)
import { build } from 'esbuild'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const outdir = path.resolve(root, process.argv.find((a) => a.startsWith('--outdir='))?.slice(9) ?? 'dist')
const common = {
  absWorkingDir: root,
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron'],
  sourcemap: 'linked',
  logLevel: 'warning'
}

await Promise.all([
  build({ ...common, entryPoints: ['src/main.ts'], outfile: path.join(outdir, 'main.js'), format: 'esm' }),
  build({ ...common, entryPoints: ['src/preload.ts'], outfile: path.join(outdir, 'preload.js'), format: 'cjs' })
])
