import { Link } from 'expo-router'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { DemoPanel } from '../../src/debug/DemoPanel.tsx'
import { LoopHud } from '../../src/debug/LoopHud.tsx'

/** Debug → Loop: the game loop seen running — its timing figures and a character farming, as text. */
export default function LoopDebugScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Link href="/more" dismissTo style={styles.back}>
          ‹ Back
        </Link>
        <Text style={styles.title}>Loop</Text>
      </View>
      <LoopHud />
      <DemoPanel />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#1b1b24' },
  content: { padding: 12, paddingTop: 36, maxWidth: 480, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  back: { color: '#8fb4ff', fontSize: 14 },
  title: { flex: 1, color: '#ffffff', fontSize: 18, fontWeight: '700' }
})
