import { SELF_TEST_EXPECTED, runBenchmark, selfTest, textChecksum, type GameData } from '@ro-idle/game-core'

export interface SelfTestReport {
  /** Length and checksum of the self-test's save text on this machine. */
  length: number
  checksum: number
  expected: { length: number; checksum: number }
  /** True when this machine worked the fixed hour out exactly as the development PC did. */
  same: boolean
  /** Real milliseconds the self-test's game hour took. */
  selfTestMs: number
  /** The speed benchmark: fights in 8 game hours and the real milliseconds they took. */
  benchmark: { fights: number; ms: number }
}

/**
 * Runs the engine's determinism self-test and its speed benchmark on whatever is running the app (Hermes on
 * the phone, a browser, Node in tests) and compares the result with the value pinned on the development PC.
 */
export function runSelfTest(data: GameData, nowMs: () => number): SelfTestReport {
  const startedAt = nowMs()
  const text = selfTest(data)
  const selfTestMs = nowMs() - startedAt
  const length = text.length
  const checksum = textChecksum(text)
  return {
    length,
    checksum,
    expected: SELF_TEST_EXPECTED,
    same: length === SELF_TEST_EXPECTED.length && checksum === SELF_TEST_EXPECTED.checksum,
    selfTestMs,
    benchmark: runBenchmark(data, nowMs)
  }
}
