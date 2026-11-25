import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export const repoRoot = resolve(here, '../../..')
export const clientDir = process.env['RO_CLIENT_DIR'] ?? 'F:/ro-client'
export const referenceDir = process.env['RO_REFERENCE_DIR'] ?? join(repoRoot, 'reference')
export const gameDataDir = join(repoRoot, 'packages/game-data/data')
export const defaultOutDir = join(repoRoot, 'assets-out')

/** Archives in priority order: a file in an earlier archive hides the same file in a later one. */
export const archiveNames = ['rdata.grf', 'data.grf'] as const

export const clientAvailable = archiveNames.every((name) => existsSync(join(clientDir, name)))

export const skipMessage = `RO client archives not found in ${clientDir} (set RO_CLIENT_DIR): test skipped`
