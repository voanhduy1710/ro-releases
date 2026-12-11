import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type SectionName = 'monsters' | 'items' | 'players' | 'ui' | 'palettes' | 'backgrounds' | 'tables' | 'music' | 'minimaps' | 'sounds'

/** One thing that was wanted and could not be extracted. */
export interface Gap {
  name: string
  id?: number
  reason: string
}

/** What one command (monsters, items, players or ui) reports about its own run. */
export interface SectionReport {
  /** Where the list of wanted things came from. */
  wantedFrom: string
  wanted: number
  found: number
  /** found ÷ wanted, as a percentage with one decimal. */
  coverage: string
  seconds: number
  gaps: Gap[]
  /** Things that were extracted but deserve a look, and lookup tables that could not be read. */
  warnings: string[]
  /** File format versions met, for example `{ "SPR 2.1": 998 }`. */
  versions: Record<string, number>
}

export interface SectionResult {
  /** Goes into manifest.json under the section's name: what exists and where. */
  manifest: unknown
  report: SectionReport
}

export function coverage(found: number, wanted: number): string {
  return wanted === 0 ? 'n/a' : `${((found / wanted) * 100).toFixed(1)}%`
}

export function formatVersion(kind: 'SPR' | 'ACT', version: number): string {
  return `${kind} ${version >> 8}.${version & 0xff}`
}

/**
 * Stores one command's results in `manifest.json` and `gap-report.json`, leaving the other commands' sections as
 * they were, so `monsters`, `items`, `players` and `ui` can be run separately.
 */
export function writeSection(outDir: string, name: SectionName, result: SectionResult): void {
  mkdirSync(outDir, { recursive: true })
  mergeInto(join(outDir, 'manifest.json'), name, result.manifest)
  mergeInto(join(outDir, 'gap-report.json'), name, result.report)
}

function mergeInto(path: string, section: SectionName, value: unknown): void {
  const current: Record<string, unknown> = existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>)
    : {}
  const next = { ...current, format: 1, generatedAt: new Date().toISOString(), [section]: value }
  writeFileSync(path, `${JSON.stringify(next, null, 1)}\n`)
}
