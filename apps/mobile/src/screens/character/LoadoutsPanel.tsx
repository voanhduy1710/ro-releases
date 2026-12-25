import { useState } from 'react'
import { View } from 'react-native'
import type { Character, GameState, Loadout } from '@ro-idle/game-core'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { useRulesQuestion } from '../party/RulesQuestion.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { cardNames, pieceLabel } from '../storage/refine-view.ts'

/** The set's pieces as they are now (refine and cards may have changed since it was saved); a sold one is "gone". */
function setPieces(loadout: Loadout, state: GameState): string {
  const data = getGameData()
  return Object.values(loadout.equipment).map((saved) => {
    const now = state.account.storage.pieces[saved.id]
    if (now === undefined || now.itemId !== saved.itemId) return `${pieceLabel(saved, data)} (gone)`
    return `${pieceLabel(now, data)}${now.cards.length > 0 ? ` (${cardNames(now, data).join(', ')})` : ''}`
  }).join(' · ')
}

/** Reads one line of text, so that other loot coming in does not draw the page again. */
function SetPieces({ loadout }: { loadout: Loadout }) {
  const text = useGame((s) => setPieces(loadout, s.state))
  return text === '' ? null : <Text kind="small" tone="muted">{text}</Text>
}

export function LoadoutsPanel({ character }: { character: Character }) {
  const [name, setName] = useState('Everyday')
  const [rules, setRules] = useState(true)
  const notices = useGame(s => s.commandNotices)
  const { note, send } = useSend()
  const rulesQuestion = useRulesQuestion()
  return <Window title="Saved loadouts">
    <View style={{ gap: 6 }}>
      <Text kind="small">Save the exact gear and ammunition. A piece you refine or card later still belongs to the set. Pieces that are gone or worn by somebody else are reported; the rest is equipped.</Text>
      <TextField value={name} onChangeText={setName} accessibilityLabel="Loadout name" />
      <Button label={`Include skill rules: ${rules ? 'yes' : 'no'}`} selected={rules} onPress={() => setRules(!rules)} />
      <Button label="Save current loadout" disabled={!name.trim()} onPress={() => send({ kind: 'saveLoadout', characterId: character.id, name, includeRules: rules }, 'Loadout saved.')} />
      {(character.loadouts ?? []).map(l => <View key={l.name} style={{ gap: 3 }}>
        <Text kind="small">{l.name}{character.currentLoadout === l.name ? ' · last selected' : ''} · {Object.keys(l.equipment).length} pieces{l.rules ? ' + rules' : ''}</Text>
        <SetPieces loadout={l} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Button label={`Equip ${l.name}`} onPress={() => rulesQuestion.ask({ kind: 'applyLoadout', characterId: character.id, name: l.name }, (command) => send(command, 'Loadout applied. Check any missing items below.'))} />
          <Button label="Delete loadout" onPress={() => send({ kind: 'deleteLoadout', characterId: character.id, name: l.name })} />
        </View>
      </View>)}
      <NoteLine note={note} />
      {(notices ?? []).map((n, i) => <Text key={i} kind="small" tone="bad">{n}</Text>)}
    </View>
    {rulesQuestion.popup}
  </Window>
}
