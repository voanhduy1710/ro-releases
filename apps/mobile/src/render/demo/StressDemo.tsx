import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import { SpriteCanvas, type SpriteSpec, spriteNowMs } from '../SpriteCanvas.tsx'
import { headStyles, jobNames, monsterNames } from './catalogue.ts'
import { useFps } from './use-fps.ts'

const WIDTH = 360
const HEIGHT = 420
const PER_ROW = 6
const SIDE = 12
/** One sprite is knocked into its `hurt` action this often, the way fight events will re-render the scene. */
const EVENT_EVERY_MS = 300
const SWING_MS = 600

/** Small monsters with different sheets, so twelve fit side by side; any that are not bundled are replaced. */
const WANTED = ['PORING', 'LUNATIC', 'FABRE', 'PUPA', 'WILOW', 'CHONCHON', 'RODA_FROG', 'SPORE', 'POPORING', 'DROPS', 'ROCKER', 'PICKY']

function stressMonsters(): string[] {
  const names = WANTED.filter((name) => monsterNames.includes(name))
  for (const name of monsterNames) {
    if (names.length >= SIDE) break
    if (!names.includes(name)) names.push(name)
  }
  return names
}

/** The full fight scene load: twelve monsters above facing the party, twelve party members below seen from behind. */
export function StressDemo() {
  const { fps, worstFrameMs } = useFps()
  const [startedAtMs] = useState(spriteNowMs)
  const [event, setEvent] = useState({ count: 0, atMs: startedAtMs })

  useEffect(() => {
    const timer = setInterval(() => setEvent((last) => ({ count: last.count + 1, atMs: spriteNowMs() })), EVENT_EVERY_MS)
    return () => clearInterval(timer)
  }, [])

  const cast = useMemo(() => {
    const monsters = stressMonsters().map((name, index) => ({
      key: `monster-${index}`,
      sheet: assetIndex.monsterSheet(name),
      label: name,
      group: index % 2 === 0 ? 'idle' : 'attack',
      facing: 0,
      x: 35 + (index % PER_ROW) * 58,
      y: 90 + Math.floor(index / PER_ROW) * 70
    }))
    const party = Array.from({ length: SIDE }, (_, index) => {
      const job = jobNames[index % jobNames.length] ?? 'Novice'
      const gender = index % 2 === 0 ? ('Male' as const) : ('Female' as const)
      return {
        key: `party-${index}`,
        sheet: assetIndex.bodySheet(job, gender) ?? assetIndex.bodySheet(job, 'Male') ?? assetIndex.bodySheet(job, 'Female'),
        head: assetIndex.headSheet(headStyles[index % headStyles.length] ?? 1, gender),
        label: job,
        group: index % 2 === 0 ? 'attack1' : 'walk',
        facing: 4,
        x: 35 + (index % PER_ROW) * 58,
        y: 300 + Math.floor(index / PER_ROW) * 90
      }
    })
    return [...monsters, ...party]
  }, [])

  const sprites = useMemo<SpriteSpec[]>(
    () =>
      cast.map((member, index) =>
        index === event.count % cast.length
          ? { ...member, group: 'hurt', startedAtMs: event.atMs }
          : { ...member, mode: 'loop', durationMs: SWING_MS, startedAtMs }
      ),
    [cast, event, startedAtMs]
  )

  return (
    <View>
      <Text style={styles.reading} testID="fps">
        {cast.length} sprites · {fps} frames/s · longest frame {worstFrameMs} ms
      </Text>
      <View style={styles.stage}>
        <SpriteCanvas width={WIDTH} height={HEIGHT} sprites={sprites} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  reading: { color: '#ffffff', fontSize: 14, textAlign: 'center', marginBottom: 6 },
  stage: { width: WIDTH, height: HEIGHT, alignSelf: 'center', backgroundColor: '#6fa84a', borderRadius: 4, overflow: 'hidden' }
})
