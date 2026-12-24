import { Link } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { getGameData } from '../../src/data/game-data.ts'
import { runSelfTest, type SelfTestReport } from '../../src/debug/run-self-test.ts'
import { SaveProofLines } from '../../src/save/SaveProofLines.tsx'

/**
 * Debug → Self-test: proof that the rules give the same game on this device as on the development PC, and how
 * fast they run here. It plays a fixed game hour and compares the save text's length and checksum with the
 * pinned ones, then runs the 8-hour speed benchmark. Opening the screen runs it.
 */
export default function SelfTestScreen() {
  const [report, setReport] = useState<SelfTestReport | string | null>(null)

  useEffect(() => {
    // After the first paint, so that "Running…" is on screen while the engine works.
    const timer = setTimeout(() => {
      try {
        setReport(runSelfTest(getGameData(), () => performance.now()))
      } catch (thrown) {
        setReport(thrown instanceof Error ? thrown.message : String(thrown))
      }
    }, 50)
    return () => clearTimeout(timer)
  }, [])

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Link href="/more" dismissTo style={styles.back}>
          ‹ Back
        </Link>
        <Text style={styles.title}>Self-test</Text>
      </View>
      {report === null ? <Text style={styles.line}>Running…</Text> : null}
      {typeof report === 'string' ? <Text style={styles.bad}>The self-test threw: {report}</Text> : null}
      {report !== null && typeof report !== 'string' ? (
        <>
          <Text style={report.same ? styles.good : styles.bad} testID="self-test-verdict">
            {report.same ? 'SAME as the development PC' : 'DIFFERENT from the development PC'}
          </Text>
          <Text style={styles.line}>
            Here: length {report.length}, checksum {report.checksum}
          </Text>
          <Text style={styles.line}>
            Pinned: length {report.expected.length}, checksum {report.expected.checksum}
          </Text>
          <Text style={styles.line}>One game hour took {report.selfTestMs.toFixed(0)} ms.</Text>
          <Text style={styles.line}>
            Benchmark: {report.benchmark.fights} fights in 8 game hours, {report.benchmark.ms.toFixed(0)} ms.
          </Text>
        </>
      ) : null}
      {report !== null ? <SaveProofLines /> : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#1b1b24' },
  content: { padding: 12, paddingTop: 36, maxWidth: 480, width: '100%', alignSelf: 'center', gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  back: { color: '#8fb4ff', fontSize: 14 },
  title: { flex: 1, color: '#ffffff', fontSize: 18, fontWeight: '700' },
  line: { color: '#d0d0dc', fontSize: 15 },
  good: { color: '#8ce0a0', fontSize: 18, fontWeight: '700' },
  bad: { color: '#ff9a8c', fontSize: 18, fontWeight: '700' }
})
