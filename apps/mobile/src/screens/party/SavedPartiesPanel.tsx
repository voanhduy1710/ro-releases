import { useState } from 'react'
import { View } from 'react-native'
import type { SavedParty } from '@ro-idle/game-core'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { useMoveConfirm } from './MoveConfirm.tsx'
import { useRulesQuestion } from './RulesQuestion.tsx'
import { NoteLine, useSend } from './use-send.tsx'

export function SavedPartiesPanel({ partyId }: { partyId: string }) {
  const party = useGame(s => s.state.parties[partyId])
  const saved = useGame(s => s.state.account.savedParties)
  const characters = useGame(s => s.state.characters)
  const notices = useGame(s => s.commandNotices)
  const [name, setName] = useState('My team')
  const [loadouts, setLoadouts] = useState<Record<string, string>>({})
  const { note, send } = useSend()
  const move = useMoveConfirm()
  const rulesQuestion = useRulesQuestion()
  const apply = (preset: SavedParty): void => {
    const check = (at: number): void => {
      const member = preset.members[at]
      if (!member) { rulesQuestion.ask({ kind: 'applySavedParty', partyId, name: preset.name }, (command) => send(command, 'Saved members applied.')); return }
      if (!gameStore.getState().state.characters[member.characterId]) { check(at + 1); return }
      move.ask(member.characterId, partyId, () => check(at + 1))
    }
    check(0)
  }
  return <Window title="Saved parties">
    <View style={{ gap: 6 }}>
      <Text kind="small">Apply moves saved members here using the normal party rules and selected loadouts. Existing members stay; the 12-member limit still applies.</Text>
      <TextField value={name} onChangeText={setName} accessibilityLabel="Saved party name" />
      {party?.members.map(id => <View key={id} style={{ gap: 3 }}>
        <Text kind="small">{characters[id]?.name} · loadout</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Button label="Keep gear" selected={(loadouts[id] ?? characters[id]?.currentLoadout ?? '') === ''} onPress={() => setLoadouts({ ...loadouts, [id]: '' })} />
          {(characters[id]?.loadouts ?? []).map(l => <Button key={l.name} label={l.name} selected={(loadouts[id] ?? characters[id]?.currentLoadout) === l.name} onPress={() => setLoadouts({ ...loadouts, [id]: l.name })} />)}
        </View>
      </View>)}
      <Button label="Save this party" disabled={!name.trim() || !party?.members.length} onPress={() => send({ kind: 'saveParty', partyId, name, loadouts }, 'Party saved.')} />
      {(saved ?? []).map(p => <View key={p.name} style={{ gap: 3 }}>
        <Text kind="small">{p.name}: {p.members.map(m => `${characters[m.characterId]?.name ?? `Missing ${m.characterId}`}${m.loadout ? ` (${m.loadout})` : ''}`).join(', ')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Button label={`Apply ${p.name}`} onPress={() => apply(p)} />
          <Button label="Delete saved party" onPress={() => send({ kind: 'deleteSavedParty', name: p.name })} />
        </View>
      </View>)}
      <NoteLine note={note} />
      {(notices ?? []).map((n, i) => <Text key={i} kind="small" tone="bad">{n}</Text>)}
    </View>
    {move.popup}
    {rulesQuestion.popup}
  </Window>
}
