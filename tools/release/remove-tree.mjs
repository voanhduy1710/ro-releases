import { lstatSync, mkdtempSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'

/** Node/extended paths first; Windows robocopy can purge stubborn long-path dependency trees as a fallback. */
export function removeTree(dir) {
  const target = path.resolve(dir)
  if (target === path.parse(target).root) throw new Error('Refusing to remove a drive root')
  const extended = path.toNamespacedPath(target)
  try { rmSync(extended, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); return }
  catch (error) {
    if (process.platform !== 'win32') throw error
    // A mirror must never traverse a junction into another checkout.
    try { if (lstatSync(extended).isSymbolicLink()) throw error }
    catch (checkError) { if (checkError.code === 'ENOENT') return; throw checkError }
  }
  const empty = mkdtempSync(path.join(os.tmpdir(), 'ro-release-empty-'))
  try {
    // Robocopy supports long paths itself; this Windows build rejects the \\?\ prefix as a network path.
    const result = spawnSync('robocopy.exe', [empty, target, '/MIR', '/XJ', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS'], { stdio: 'ignore', windowsHide: true })
    if (result.error || result.status === null || result.status >= 8) throw new Error('Could not purge the release folder with robocopy')
    rmSync(extended, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  } finally { rmSync(empty, { recursive: true, force: true }) }
}
