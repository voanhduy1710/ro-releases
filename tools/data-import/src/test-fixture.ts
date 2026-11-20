import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { openReference, type Reference } from './reference.ts'

/** For tests: a throw-away reference folder holding just the given files (relative path to content). */
export function fixtureReference(files: Record<string, string | Buffer>): Reference {
  const root = mkdtempSync(join(tmpdir(), 'ro-idle-reference-'))
  for (const [relPath, content] of Object.entries(files)) {
    const path = join(root, relPath)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return openReference(root)
}
