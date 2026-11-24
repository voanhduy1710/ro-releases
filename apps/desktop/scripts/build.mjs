// Bundles the Electron shell:
// - src/main.ts    -> dist/main.js     (ESM; Electron 45 loads an ES module main from a "type": "module" package)
// - src/preload.ts -> dist/preload.js  (ONE CommonJS file: a sandboxed preload can only `require` Electron
//                                       built-ins, never ES modules or other local files)
// `electron` stays external in both. main.js also carries electron-updater (CommonJS, bundled in: the packaged app
// has no node_modules), so it gets a `require` made with createRequire for that code's own require calls.
// The update token: secrets/update-token.txt (git-ignored) at the repo root, read now and written into main.js;
// without the file the build has no token and its updater stays off ("no update token in this build").
// Devtools: a packaged exe refuses --remote-debugging-port and other devtools switches (src/devtools-guard.ts)
// unless this build runs with RO_IDLE_ALLOW_DEVTOOLS=1, which puts __RO_IDLE_ALLOW_DEVTOOLS__ = true into main.js.
// Usage: node scripts/build.mjs [--outdir=<folder>]   (default: dist)
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const outdir = path.resolve(root, process.argv.find((a) => a.startsWith('--outdir='))?.slice(9) ?? 'dist')

function readToken() {
  try {
    return readFileSync(path.resolve(root, '../../secrets/update-token.txt'), 'utf8').trim()
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw new Error('Could not read secrets/update-token.txt')
  }
}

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
  build({
    ...common,
    entryPoints: ['src/main.ts'],
    outfile: path.join(outdir, 'main.js'),
    format: 'esm',
    banner: { js: "import { createRequire as __roIdleCreateRequire } from 'node:module'; const require = __roIdleCreateRequire(import.meta.url);" },
    define: {
      __RO_IDLE_UPDATE_TOKEN__: JSON.stringify(readToken()),
      __RO_IDLE_ALLOW_DEVTOOLS__: JSON.stringify(process.env.RO_IDLE_ALLOW_DEVTOOLS === '1')
    }
  }),
  build({ ...common, entryPoints: ['src/preload.ts'], outfile: path.join(outdir, 'preload.js'), format: 'cjs' })
])
