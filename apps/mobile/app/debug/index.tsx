import Constants from 'expo-constants'
import { Link } from 'expo-router'
import { Image, StyleSheet, Text, View } from 'react-native'
import { assetIndex } from '../../src/data/asset-index.ts'
import { dataSummary } from '../../src/data/data-summary.ts'
import { SkiaSwatch } from '../../src/smoke/skia-swatch.tsx'
import { smokeSummary } from '../../src/smoke/smoke-summary.ts'

/** Debug: shows that the app, the rules library, the bundled data and art, and Skia all run, and links to the other debug screens. Opened from More. */
export default function DebugScreen() {
  const summary = smokeSummary(Constants.expoConfig?.version ?? 'unknown')
  const data = dataSummary()
  console.log(data)
  const poring = assetIndex.monsterSheet('PORING')
  const potion = assetIndex.itemIcon(501)
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>RO Idle {summary.appVersion}</Text>
      <Text style={styles.line}>Save version: {summary.saveVersion}</Text>
      <Text style={styles.line}>Seed: {summary.seed}</Text>
      <Text style={styles.line}>First random number: {summary.firstRandom.toFixed(6)}</Text>
      <Text style={styles.line}>{data}</Text>
      {poring && poring.json.width > 0 ? (
        <Image source={poring.image} style={{ width: poring.json.width / 2, height: poring.json.height / 2 }} />
      ) : null}
      {potion !== null ? <Image source={potion} style={styles.icon} /> : null}
      <SkiaSwatch />
      <Link href="/more" dismissTo style={styles.link}>Back to More</Link>
      <Link href="/kit" style={styles.link}>UI kit</Link>
      <Link href="/debug/sprites" style={styles.link}>Debug → Sprites</Link>
      <Link href="/debug/loop" style={styles.link}>Debug → Loop</Link>
      <Link href="/debug/self-test" style={styles.link}>Debug → Self-test</Link>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#1b1b24' },
  title: { color: '#ffffff', fontSize: 24, fontWeight: '700' },
  line: { color: '#d0d0dc', fontSize: 16, textAlign: 'center' },
  icon: { width: 24, height: 24 },
  link: { color: '#8cb4ff', fontSize: 18, padding: 12 }
})
