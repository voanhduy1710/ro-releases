import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/** Root of this repository (the folder that holds `reference/`, `packages/` and `tools/`). */
export const repoRoot = resolve(here, '../../..')

/** Where the generated JSON goes. Git-ignored. */
export const defaultOutDir = join(repoRoot, 'packages/game-data/data')

/** A read-only view of an rAthena checkout. Paths are relative to its root and use forward slashes. */
export type Reference = {
  readonly root: string
  exists(relPath: string): boolean
  readText(relPath: string): string
  readBytes(relPath: string): Buffer
  /** Commit hash of the checkout, or null when it is not a git repository. */
  commit(): string | null
}

export function openReference(root: string = process.env.RO_REFERENCE_DIR ?? join(repoRoot, 'reference')): Reference {
  const abs = (relPath: string): string => join(root, relPath)
  return {
    root,
    exists: (relPath) => existsSync(abs(relPath)),
    readText: (relPath) => readFileSync(abs(relPath), 'utf8'),
    readBytes: (relPath) => readFileSync(abs(relPath)),
    commit: () => {
      try {
        const out = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        })
        return out.trim()
      } catch {
        return null
      }
    }
  }
}

/** A problem in a reference file that stops the import. Always names the file and, when known, the line. */
export class ImportError extends Error {
  readonly file: string
  readonly line: number | null

  constructor(file: string, line: number | null, problem: string) {
    super(`${file}${line === null ? '' : `:${line}`}: ${problem}`)
    this.name = 'ImportError'
    this.file = file
    this.line = line
  }
}
