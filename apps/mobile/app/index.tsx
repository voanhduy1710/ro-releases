import Constants from 'expo-constants'
import { StyleSheet, Text, View } from 'react-native'
import { SkiaSwatch } from '../src/smoke/skia-swatch.tsx'
import { smokeSummary } from '../src/smoke/smoke-summary.ts'

/** First screen: shows that the app, the rules library and Skia all run. Replaced by the real screens in Task 8. */
export default function SmokeScreen() {
  const summary = smokeSummary(Constants.expoConfig?.version ?? 'unknown')
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>RO Idle {summary.appVersion}</Text>
      <Text style={styles.line}>Save version: {summary.saveVersion}</Text>
      <Text style={styles.line}>Seed: {summary.seed}</Text>
      <Text style={styles.line}>First random number: {summary.firstRandom.toFixed(6)}</Text>
      <SkiaSwatch />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#1b1b24' },
  title: { color: '#ffffff', fontSize: 24, fontWeight: '700' },
  line: { color: '#d0d0dc', fontSize: 16 }
})
