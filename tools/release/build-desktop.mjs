// Builds the Windows exe (stage 7 Task 3): the web export of apps/mobile, its check, the Electron shell, then
// electron-builder (NSIS, x64, never published from here). Run from anywhere: `pnpm desktop:build`.
//   --skip-web-export   reuse apps/mobile/dist as it is (still checked)
// The exe updates itself from the public release feed; no token goes into it.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fail, mobile, root, run } from './shared.mjs'
import { timed } from './timing.mjs'
import { checkWebExport } from '../../apps/mobile/scripts/check-web-export.mjs'

try {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--skip-web-export')) throw new Error('Usage: node tools/release/build-desktop.mjs [--skip-web-export]')
  const desktop = path.join(root, 'apps/desktop')
  const version = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8')).version
  const env = { ...process.env, CI: '1' }
  if (!args.includes('--skip-web-export')) timed('web-export', () => run('pnpm', ['--filter', '@ro-idle/mobile', 'export:web'], { env }))
  timed('web-check', () => {
    const problems = checkWebExport(path.join(mobile, 'dist'), version)
    if (problems.length) throw new Error(problems.join('\n'))
    console.log(`PASS web export: assets, native-module exclusion and embedded Expo version ${version}`)
  })
  timed('electron-build', () => run('pnpm', ['--filter', '@ro-idle/desktop', 'build'], { env }))
  timed('nsis-package', () => run('pnpm', ['--filter', '@ro-idle/desktop', 'package'], { env }))

  const release = path.join(desktop, 'release')
  const setup = path.join(release, `RO-Idle-Setup-${version}.exe`)
  const outputs = [setup, `${setup}.blockmap`, path.join(release, 'latest.yml'), path.join(release, 'win-unpacked', 'RO Idle.exe')]
  const missing = outputs.filter((file) => !existsSync(file))
  if (missing.length > 0) throw new Error(`electron-builder finished without ${missing.join(', ')}`)
  for (const file of outputs) console.log(`${file} (${(statSync(file).size / 1_048_576).toFixed(2)} MB)`)
} catch (error) {
  fail(error)
}
