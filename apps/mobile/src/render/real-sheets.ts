import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SheetJson } from '@ro-idle/game-data'

/** Test helper: reads real sheets from the extractor's output, which is never in git. */
const assetsOut = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../assets-out')

export const haveRealSheets = existsSync(resolve(assetsOut, 'monsters/ANUBIS.json'))

export const skipReason = `skipped: needs ${assetsOut} (run "pnpm assets:extract all")`

/** `path` is relative to assets-out and has no extension, e.g. `monsters/ANUBIS`. */
export function readSheet(path: string): SheetJson {
  return JSON.parse(readFileSync(resolve(assetsOut, `${path}.json`), 'utf8')) as SheetJson
}
