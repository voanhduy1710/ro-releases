import { useEffect, useState } from 'react'
import { StyleSheet, Text } from 'react-native'
import { getGameData } from '../data/game-data.ts'
// No file extension on purpose: the bundler then takes `device-storage.web.ts` for the browser and the exe.
import { deviceStorage } from './device-storage'
import { SAVE_PROOF_EXPECTED, runSaveProof, type SaveProofReport } from './save-proof.ts'

/** The save may take this long on the phone before the automatic save has to move off the frame (plan, Task 10). */
const SAVE_LIMIT_MS = 500

/**
 * The save's lines on Debug → Self-test: whether the largest plausible game saves to the same text here as on
 * the development PC and reads back whole, and how long a save takes on this device. Runs when shown.
 */
export function SaveProofLines() {
  const [report, setReport] = useState<SaveProofReport | string | null>(null)

  useEffect(() => {
    // After the engine's self-test above has had its turn.
    const timer = setTimeout(() => {
      runSaveProof(getGameData(), () => performance.now(), deviceStorage).then(setReport, (thrown: unknown) =>
        setReport(thrown instanceof Error ? thrown.message : String(thrown))
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [])

  if (report === null) return <Text style={styles.line}>Save proof: running…</Text>
  if (typeof report === 'string') return <Text style={styles.bad}>The save proof threw: {report}</Text>
  const good = report.same && report.roundTrip && report.cutRefused
  return (
    <>
      <Text style={good ? styles.good : styles.bad} testID="save-proof-verdict">
        {good ? 'Save: SAME text as the development PC' : 'Save: NOT as on the development PC'}
      </Text>
      <Text style={styles.line}>
        30 characters, 5,060 pieces, a fight under way: length {report.length}, checksum {report.checksum} (pinned{' '}
        {SAVE_PROOF_EXPECTED.length}, {SAVE_PROOF_EXPECTED.checksum}).
      </Text>
      <Text style={styles.line}>
        Reads back {report.roundTrip ? 'equal' : 'DIFFERENT'}; a text cut at half is {report.cutRefused ? 'refused as damaged' : 'NOT refused'}.
      </Text>
      <Text style={report.saveMs < SAVE_LIMIT_MS ? styles.line : styles.bad} testID="save-proof-times">
        To text {report.serializeMs.toFixed(1)} ms, back {report.parseMs.toFixed(1)} ms, one whole save to this device{' '}
        {report.saveMs.toFixed(1)} ms (limit {SAVE_LIMIT_MS}).
      </Text>
    </>
  )
}

const styles = StyleSheet.create({
  line: { color: '#d0d0dc', fontSize: 15 },
  good: { color: '#8ce0a0', fontSize: 18, fontWeight: '700', marginTop: 12 },
  bad: { color: '#ff9a8c', fontSize: 18, fontWeight: '700', marginTop: 12 }
})
