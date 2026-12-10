import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Character, WornSlot } from '@ro-idle/game-core'
import { useGame, useParty } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { useLook } from '../../ui/look.tsx'
import { Window } from '../../ui/Window.tsx'
import { CharacterCard } from './CharacterCard.tsx'
import { ConfirmPopup } from './ConfirmPopup.tsx'
import { EquipStatusWindow } from './EquipStatusWindow.tsx'
import { headerView } from './header-view.ts'
import { useNotice } from './notice.tsx'
import { statRows, weightText } from './stat-rows.ts'
import { useDerived, useStateView } from './use-derived.ts'
import { AttentionCard } from './AttentionCard.tsx'
import { JobChangeCard } from './JobChangeCard.tsx'
import { LookCard } from './LookCard.tsx'

/**
 * Status: the card, what wants attention (points to spend in the Spend sheet, the build plan beside them), the
 * client's Equip and Status windows (the six stats, Atk to Guild), the reset button, then job change and look.
 */
export function StatusTab({ character, onOpenSlot }: { character: Character; onOpenSlot?: ((slot: WornSlot) => void) | undefined }) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const party = useParty(character.partyId ?? '')
  const derived = useDerived(character)
  const { send } = useNotice()
  const [confirmReset, setConfirmReset] = useState(false)
  // The flat panel's usual 10 px margin would cost the art its width; the art frame keeps its own border.
  const flat = useLook() === 'b'

  const rows = statRows(character, derived)

  return (
    <>
      <CharacterCard character={character} view={headerView(character, party, derived, data)} />
      <View style={{ height: 6 }} />
      <AttentionCard character={character} />
      <Window title="Equip" contentStyle={flat ? styles.flatContent : undefined}>
        <EquipStatusWindow character={character} derived={derived} state={state} data={data} rows={rows} onSlot={onOpenSlot} />
        <View style={styles.controls}>
          <View style={{ flex: 1 }} />
          <Button label="Reset stats" onPress={() => setConfirmReset(true)} minWidth={100} testID="reset-stats" />
        </View>
        <Text kind="small" tone="muted" style={styles.weight}>
          {`Weight ${weightText(derived)}`}
        </Text>
      </Window>
      <View style={{ height: 6 }} />
      <JobChangeCard character={character} />
      <View style={{ height: 6 }} />
      <LookCard character={character} />
      <ConfirmPopup
        visible={confirmReset}
        title="Reset stats"
        text="Every stat goes back to 1 and the points come back to spend again. It costs nothing."
        confirmLabel="Reset"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          if (send({ kind: 'resetStats', characterId: character.id })) setConfirmReset(false)
        }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  flatContent: { paddingHorizontal: 2, paddingTop: 4, paddingBottom: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6, paddingHorizontal: 4 },
  weight: { marginTop: 2, paddingHorizontal: 4 }
})
