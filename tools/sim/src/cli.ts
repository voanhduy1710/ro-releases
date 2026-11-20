import { performance } from 'node:perf_hooks'
import { loadGameData } from './load-data.ts'
import { parseOptions, SimError } from './options.ts'
import { formatReport } from './report.ts'
import { simulate } from './simulate.ts'

/** The `pnpm sim` command: prints the report, or one line saying why the request was refused (exit code 1). */
function main(argv: string[]): number {
  try {
    const options = parseOptions(argv)
    const { numbers, calcMs } = simulate(loadGameData(), options, () => performance.now())
    console.log(formatReport(numbers, calcMs))
    return 0
  } catch (error) {
    if (!(error instanceof SimError)) throw error
    console.error(`Refused: ${error.message}`)
    return 1
  }
}

process.exitCode = main(process.argv.slice(2))
