import { defineConfig } from 'vitest/config'
import base from './vitest.config.ts'

/**
 * `pnpm bench`: the wall-clock checks, one file at a time and nothing else running, with the budgets the tests
 * name. The parallel `pnpm test` skips them (each test reads `RO_IDLE_BENCH`), as a shared PC makes them flaky.
 */
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'tools/sim/src/bench-catchup.test.ts',
      'tools/sim/src/catch-up.test.ts',
      'tools/sim/src/simulate.test.ts',
      'packages/game-core/src/statuses/benchmark.test.ts',
      'packages/game-core/src/companions/combatant.test.ts',
      'packages/game-core/src/companions/upkeep.test.ts',
      'packages/game-core/src/background/shape.test.ts',
      'packages/game-core/src/combat/physical.test.ts',
      'packages/game-core/src/storage/query.test.ts',
      'apps/mobile/src/store/catch-up-skip.test.ts'
    ],
    env: { RO_IDLE_BENCH: '1' },
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1
  }
})
