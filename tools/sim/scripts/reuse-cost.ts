// Cost of the stale-rate reuse window (2026-11-30 note, docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md):
// the 8-hour bench catch-up (median of 3 after a warm-up) and the measurements per party over 8 hours and 30 days,
// for each `rateReuseGrowth` given. Usage: pnpm exec tsx tools/sim/scripts/reuse-cost.ts 2 0
import { performance } from 'node:perf_hooks'
import { advance, measureCount, tuning } from '@ro-idle/game-core'
import { benchCatchup, catchupBenchState } from '../src/bench-catchup.ts'
import { loadGameData } from '../src/load-data.ts'

const data = loadGameData()
const DAY = 86_400_000
for (const growth of process.argv.slice(2).map(Number)) {
  ;(tuning as { rateReuseGrowth: number }).rateReuseGrowth = growth
  const start = catchupBenchState(data)
  benchCatchup(data, () => performance.now(), start)
  const runs = [0, 1, 2].map(() => benchCatchup(data, () => performance.now(), start))
  const median = runs.map((run) => run.ms).sort((a, b) => a - b)[1] as number
  const eight = runs[0]!.state
  const t = performance.now()
  const month = advance(start, data, 30 * DAY, [], { collectEvents: false }).state
  const monthMs = performance.now() - t
  const ids = Object.keys(start.parties)
  console.log(
    `growth ${growth}: 8 h median ${median.toFixed(0)} ms (budget ${runs[0]!.budgetMs}), measures ${ids.map((id) => measureCount(eight, id)).join(',')}` +
      ` | 30 days ${monthMs.toFixed(0)} ms, measures ${ids.map((id) => measureCount(month, id)).join(',')}`
  )
}
