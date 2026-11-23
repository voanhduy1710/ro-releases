import { CURRENT_SAVE_VERSION } from '@ro-idle/game-core'
import { View } from 'react-native'
import meta from '../../../../../packages/game-data/data/meta.json'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/** The data version: the first characters of the rAthena commit the data came from, and the day it was imported. */
export const dataVersion = `${meta.referenceCommit?.slice(0, 7) ?? 'unknown'} · ${meta.importedAt.slice(0, 10)}`

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <Text kind="small" tone="muted">
        {label}
      </Text>
      <Text kind="small">{value}</Text>
    </View>
  )
}

/** Where the numbers come from: the game data, and the format the save file is written in. */
export function AboutSection() {
  return (
    <Window title="About">
      <View style={{ gap: 4 }}>
        <Line label="Game data (rAthena Pre-Renewal)" value={dataVersion} />
        <Line label="Save version" value={String(CURRENT_SAVE_VERSION)} />
      </View>
    </Window>
  )
}
