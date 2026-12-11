import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { needsDataImport } from './data-ready.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
if (needsDataImport(root)) {
  console.log('Game data is missing: running pnpm data:import first.')
  const result = spawnSync('pnpm', ['data:import'], { cwd: root, stdio: 'inherit', shell: true })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
