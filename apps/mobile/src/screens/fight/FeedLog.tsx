import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { gameStore, useFeed, useGame } from '../../store/use-game.ts'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { type LogNames, buildLog, minutesText } from './feed-text.ts'

/** Lines shown at once; the log keeps more than this, the screen has room for this many. */
const VISIBLE_LINES = 8

const names: LogNames = {
  character: (id) => gameStore.getState().state.characters[id]?.name ?? id,
  map: mapDisplayName
}

/** What happened, newest on top: kills, exp, level ups, loot with icons, potions, trips to town. */
export function FeedLog() {
  const feed = useFeed()
  const data = useGame((store) => store.data)
  const lines = useMemo(() => buildLog(feed, data, names).slice(0, VISIBLE_LINES), [feed, data])
  if (lines.length === 0) {
    return (
      <Text kind="small" tone="muted" style={styles.empty}>
        Nothing yet. Kills, exp, loot and trips appear here as they happen.
      </Text>
    )
  }
  return (
    <View>
      {lines.map((line, at) => (
        <View key={line.seq} style={[styles.line, at < lines.length - 1 && styles.rule]}>
          <Text kind="small" tone="muted" style={styles.time}>
            {minutesText(line.atMs)}
          </Text>
          {line.itemId === undefined ? null : <ItemIcon itemId={line.itemId} name="" scale={1} />}
          <Text kind="label" tone={line.tone} numberOfLines={1} style={styles.text}>
            {line.text}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 8 },
  line: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  rule: { borderBottomWidth: 1, borderBottomColor: colors.line },
  time: { width: 44, fontVariant: ['tabular-nums'] },
  text: { flex: 1 }
})
