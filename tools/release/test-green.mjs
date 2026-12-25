// Record only the complete reference suite on a clean, unchanged commit. No selective test arguments accepted.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FULL_TEST_ARGS } from './release-lib.mjs'
import { fail, root, run } from './shared.mjs'
import { timed } from './timing.mjs'

try {
  if (process.argv.length !== 2) throw new Error('Usage: node tools/release/test-green.mjs')
  const marker = path.join(root, '.release-cache/tests-green.json')
  const cleanHead = () => {
    if (run('git', ['status', '--porcelain'], { stdio: 'pipe' })) throw new Error('Green test proof requires a clean working tree')
    return run('git', ['rev-parse', 'HEAD'], { stdio: 'pipe' })
  }
  const sha = cleanHead()
  rmSync(marker, { force: true })
  timed('reference-tests', () => run('pnpm', FULL_TEST_ARGS, { env: { ...process.env, RO_REFERENCE_DIR: 'C:/rAthena/reference' } }))
  if (cleanHead() !== sha) throw new Error('HEAD changed during tests; no green proof recorded')
  mkdirSync(path.dirname(marker), { recursive: true })
  writeFileSync(marker, JSON.stringify({ sha, command: 'reference-tests-v1', result: 'passed', completedAt: new Date().toISOString() }) + '\n')
  console.log(`Recorded full reference test pass for ${sha}`)
} catch (error) { fail(error) }
