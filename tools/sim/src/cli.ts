import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { loadGameData } from './load-data.ts'
import { parseOptions, parsePartyFile, SimError } from './options.ts'
import { formatReport } from './report.ts'
import { simulate } from './simulate.ts'

/** The text of the party file, or a `SimError` saying why it cannot be read. */
function readPartyFile(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    throw new SimError(`Cannot read the party file "${path}": ${(error as Error).message}`)
  }
}

/** The `pnpm sim` command: prints the report, or one line saying why the request was refused (exit code 1). */
function main(argv: string[]): number {
  try {
    const options = parseOptions(argv)
    const members = options.party === undefined ? undefined : parsePartyFile(readPartyFile(options.party), options)
    const { numbers, calcMs } = simulate(loadGameData(), options, () => performance.now(), members)
    console.log(formatReport(numbers, calcMs))
    return 0
  } catch (error) {
    if (!(error instanceof SimError)) throw error
    console.error(`Refused: ${error.message}`)
    return 1
  }
}

process.exitCode = main(process.argv.slice(2))
