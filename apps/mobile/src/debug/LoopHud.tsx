import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { loopStats } from '../store/app-loop.ts'
import type { LoopReading } from '../store/loop-stats.ts'
import { gameStore, useGame } from '../store/use-game.ts'
import { clockText } from './event-text.ts'

const READ_EVERY_MS = 1_000

/** The game clock to a tenth of a second. Re-renders ten times a second, not on every frame. */
function GameClock() {
  const tenths = useGame((store) => Math.floor(store.state.clockMs / 100))
  return <Text style={styles.value}>{clockText(tenths * 100)}</Text>
}

/**
 * The debug line: frames per second, what the engine costs per frame, the game clock and events per second. It
 * also shows how much game time passed in the last real second, which is 1.00 when the loop keeps time.
 */
export function LoopHud() {
  const [reading, setReading] = useState<LoopReading & { speed: number }>({ fps: 0, engineMs: 0, engineMsMax: 0, eventsPerSecond: 0, speed: 0 })

  useEffect(() => {
    let lastWall = Date.now()
    let lastClock = gameStore.getState().state.clockMs
    const timer = setInterval(() => {
      const wall = Date.now()
      const clock = gameStore.getState().state.clockMs
      const speed = (clock - lastClock) / Math.max(wall - lastWall, 1)
      lastWall = wall
      lastClock = clock
      setReading({ ...loopStats.read(performance.now()), speed })
    }, READ_EVERY_MS)
    return () => clearInterval(timer)
  }, [])

  return (
    <View style={styles.hud}>
      <Cell label="frames / s" value={reading.fps.toFixed(0)} />
      <Cell label="engine ms / frame" value={`${reading.engineMs.toFixed(3)} (max ${reading.engineMsMax.toFixed(1)})`} />
      <View style={styles.cell}>
        <Text style={styles.label}>game clock</Text>
        <GameClock />
      </View>
      <Cell label="game s / real s" value={reading.speed.toFixed(2)} />
      <Cell label="events / s" value={reading.eventsPerSecond.toFixed(1)} />
    </View>
  )
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  hud: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  cell: { backgroundColor: '#262633', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, minWidth: 96 },
  label: { color: '#9a9ab0', fontSize: 11 },
  value: { color: '#ffffff', fontSize: 15, fontVariant: ['tabular-nums'] }
})
