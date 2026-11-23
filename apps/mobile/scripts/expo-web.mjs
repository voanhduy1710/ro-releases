import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
const require = createRequire(import.meta.url)
const cli = path.join(path.dirname(require.resolve('expo/package.json')), 'bin/cli')
const [mode, ...args] = process.argv.slice(2)
if (mode !== 'start' && mode !== 'export') throw new Error('Expected start or export')
const result = spawnSync(process.execPath, [cli, mode, ...(mode === 'start' ? ['--web'] : ['--platform', 'web']), ...args], {
  stdio: 'inherit', env: { ...process.env, ROIDLE_WEB_BUILD: 'true' }
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
