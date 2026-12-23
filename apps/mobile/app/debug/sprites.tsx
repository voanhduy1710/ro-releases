import { Link, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SingleDemo, type SingleDemoStart } from '../../src/render/demo/SingleDemo.tsx'
import { StressDemo } from '../../src/render/demo/StressDemo.tsx'
import { Chip } from '../../src/render/demo/controls.tsx'

/**
 * Debug → Sprites: every part of the sprite renderer on one screen, kept for checking art and animation later.
 * The starting picks can be given in the address, which is how a frame is compared with the extractor's viewer:
 * `/debug/sprites?monster=ANUBIS&mgroup=attack&mfacing=7&frame=6&viewer=monster`.
 */
export default function SpritesDebugScreen() {
  const params = useLocalSearchParams<Record<string, string>>()
  const text = (name: string, fallback: string): string => params[name] ?? fallback
  const whole = (name: string, fallback: number): number => {
    const value = Number(params[name])
    return params[name] !== undefined && Number.isInteger(value) ? value : fallback
  }
  const viewer = params.viewer
  const start: SingleDemoStart = {
    monster: text('monster', 'ANUBIS'),
    monsterGroup: text('mgroup', 'attack'),
    monsterFacing: whole('mfacing', 0),
    job: text('job', 'Swordman'),
    gender: params.gender === 'Female' ? 'Female' : 'Male',
    head: whole('head', 1),
    playerGroup: text('pgroup', 'attack1'),
    playerFacing: whole('pfacing', 4),
    frame: whole('frame', -1),
    viewerLayout: viewer === 'monster' || viewer === 'player' ? viewer : 'off'
  }
  const [stress, setStress] = useState(params.stress === '1')

  if (start.viewerLayout !== 'off') return <SingleDemo start={start} />
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Link href="/more" dismissTo style={styles.back}>
          ‹ Back
        </Link>
        <Text style={styles.title}>Sprites</Text>
        <Chip text="One of each" active={!stress} onPress={() => setStress(false)} />
        <Chip text="24 at once" active={stress} onPress={() => setStress(true)} />
      </View>
      {stress ? <StressDemo /> : <SingleDemo start={start} />}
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
