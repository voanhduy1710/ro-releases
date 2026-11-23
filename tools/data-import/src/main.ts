import { defaultOutDir, ImportError, openReference } from './reference.ts'
import { REPORT_FILE, runImport, writeImport, type ImportResult } from './run.ts'

export type Output = { log(line: string): void; error(line: string): void }

/**
 * The `pnpm data:import` command. Options: `--reference <dir>` (default: RO_REFERENCE_DIR or `<repo>/reference`)
 * and `--out <dir>` (default: `packages/game-data/data`). Returns the process exit code: 0 when every file was
 * written, 1 when a reference file could not be read, in which case nothing is written.
 */
export function main(argv: string[], out: Output = console): number {
  const option = (name: string): string | undefined => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv[index + 1]
  }
  const outDir = option('--out') ?? defaultOutDir
  const ref = openReference(option('--reference'))

  let result: ImportResult
  try {
    result = runImport(ref)
  } catch (error) {
    if (!(error instanceof ImportError)) throw error
    out.error(`Import failed, nothing was written.\n  ${error.message}`)
    return 1
  }
  const sizes = writeImport(outDir, result)
  for (const line of summary(result, sizes, ref.root, outDir)) out.log(line)
  return 0
}

/** One screen: what was written, how well item scripts translated, and what needs a look. */
function summary(result: ImportResult, sizes: Record<string, number>, root: string, outDir: string): string[] {
  const { report, meta } = result
  const kb = (bytes: number): string => `${Math.round(bytes / 1024).toLocaleString('en-US')} KB`
  const lines = [`Reference ${root} @ ${meta.referenceCommit?.slice(0, 10) ?? 'no git commit'}`, `Wrote to ${outDir}:`]
  for (const [file, size] of Object.entries(sizes)) {
    const count = meta.counts[file]
    const entries = count === undefined ? '' : `${count.toLocaleString('en-US')} entries`
    lines.push(`  ${file.padEnd(20)} ${entries.padEnd(16)} ${kb(size).padStart(9)}`)
  }
  const f = report.figures
  lines.push(
    `Item scripts: ${f.itemsFullyTranslated} of ${f.itemsWithScript} scripted items fully translated (${f.itemScriptCoveragePercent}%); ` +
      `combos ${f.comboScriptCoveragePercent}%.`
  )
  lines.push(`Kafra edges: ${f.kafraEdges ?? 0}.`)
  const counts = Object.entries(report.counts()).sort((a, b) => b[1] - a[1])
  lines.push(counts.length === 0 ? 'No warnings.' : `Warnings (details in ${REPORT_FILE}):`)
  for (const [kind, count] of counts) lines.push(`  ${String(count).padStart(5)}  ${kind}`)
  return lines
}
