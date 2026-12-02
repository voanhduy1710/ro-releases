import { useState } from 'react'
import { View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'

export function LoadoutsPanel({ character }: { character: Character }) {
  const [name, setName] = useState('Everyday')
  const [rules, setRules] = useState(true)
  const notices = useGame(s => s.commandNotices)
  const { note, send } = useSend()
  return <Window title="Saved loadouts">
    <View style={{ gap: 6 }}>
      <Text kind="small">Save the exact gear and ammunition. Missing, changed or unavailable pieces are reported; the rest is equipped.</Text>
      <TextField value={name} onChangeText={setName} accessibilityLabel="Loadout name" />
      <Button label={`Include skill rules: ${rules ? 'yes' : 'no'}`} selected={rules} onPress={() => setRules(!rules)} />
      <Button label="Save current loadout" disabled={!name.trim()} onPress={() => send({ kind: 'saveLoadout', characterId: character.id, name, includeRules: rules }, 'Loadout saved.')} />
      {(character.loadouts ?? []).map(l => <View key={l.name} style={{ gap: 3 }}>
        <Text kind="small">{l.name}{character.currentLoadout === l.name ? ' · last selected' : ''} · {Object.keys(l.equipment).length} pieces{l.rules ? ' + rules' : ''}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Button label={`Equip ${l.name}`} onPress={() => send({ kind: 'applyLoadout', characterId: character.id, name: l.name }, 'Loadout applied. Check any missing items below.')} />
          <Button label="Delete loadout" onPress={() => send({ kind: 'deleteLoadout', characterId: character.id, name: l.name })} />
        </View>
      </View>)}
      <NoteLine note={note} />
      {(notices ?? []).map((n, i) => <Text key={i} kind="small" tone="bad">{n}</Text>)}
    </View>
  </Window>
}
