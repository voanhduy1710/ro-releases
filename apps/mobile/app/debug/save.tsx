import { Link } from 'expo-router'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { playDemo } from '../../src/debug/play-demo.ts'
import { SaveSection } from '../../src/save/SaveSection.tsx'
import { dispatch, gameStore, useGame } from '../../src/store/use-game.ts'
import { Button } from '../../src/ui/Button.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/**
 * Debug → Save: the save section as the More screen will show it, with a line that tells one game from
 * another and a button that starts a demo character, so saving, leaving, coming back, export and import can be
 * tried before the real screens exist.
 */
export default function SaveDebugScreen() {
  const clockMs = useGame((store) => store.state.clockMs)
  const characters = useGame((store) => store.state.characters)
  const first = Object.values(characters)[0]
  return (
    <LookScope surface="lists">
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Link href="/debug" style={styles.back}>
          ‹ Back
        </Link>
        <Text style={styles.line} testID="save-debug-game">
          Game time {Math.floor(clockMs / 1_000)} s, {Object.keys(characters).length} characters
          {first ? `; ${first.name} level ${first.baseLevel}, exp ${first.baseExp}` : ''}
        </Text>
        <Button label="Start a demo character" onPress={() => playDemo('Demo', dispatch, () => gameStore.getState().state)} testID="save-debug-demo" />
        <SaveSection />
      </ScrollView>
    </LookScope>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#1b1b24' },
  content: { padding: 12, paddingTop: 36, maxWidth: 480, width: '100%', alignSelf: 'center', gap: 10 },
  back: { color: '#8fb4ff', fontSize: 14 },
  line: { color: '#d0d0dc', fontSize: 15 }
})
