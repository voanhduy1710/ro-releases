import { EMBRYO_ITEM_ID, STONE_OF_SAGE_ITEM_ID, canCreateHomunculus, homunculusRow, type Character } from '@ro-idle/game-core'
import { useState } from 'react'
import { View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { FactLine } from '../storage/refine-parts.tsx'
import { foodText, homunculusIntimacyText, homunculusStatsText, itemName, owned, stopText } from './companion-view.ts'
import { useNotice } from './notice.tsx'

/**
 * Homunculus (stage 6 Task 5): an Alchemist's or Creator's homunculus — level, exp, HP and SP, stats, intimacy,
 * hunger and food — with Evolve; without one, Create (uses an Embryo). Feeding is the engine's (automatic).
 */
export function HomunculusWindow({ character }: { character: Character }) {
  const { send } = useNotice()
  const data = useGame((store) => store.data)
  useGame((store) => store.state.account.storage.stacks)
  const state = gameStore.getState().state
  const h = character.homunculus ?? null
  // Evolving uses up a Stone of Sage for good: it asks first.
  const [asking, setAsking] = useState(false)

  if (h === null) {
    const can = canCreateHomunculus(character)
    return (
      <Window title="Homunculus">
        <Text tone="muted">
          {can
            ? `${character.name} can make a homunculus from an Embryo (${owned(state, EMBRYO_ITEM_ID)} in storage).`
            : 'Only an Alchemist or Creator who knows Bioethics and Call Homunculus can make a homunculus.'}
        </Text>
        {can ? <Button label="Create homunculus" onPress={() => send({ kind: 'createHomunculus', characterId: character.id })} style={{ marginTop: 6 }} testID="homunculus-create" /> : null}
      </Window>
    )
  }

  const row = homunculusRow(data, h.kind)
  const next = data.homunculus.expTable.exp[h.level - 1]
  const stop = stopText(h.upkeepStopped)
  return (
    <Window title="Homunculus">
      <View testID="homunculus">
        <Text kind="heading">{`${h.name} · ${row?.name ?? h.kind}${h.evolved ? ' (evolved)' : ''}`}</Text>
        {!h.alive ? (
          <Text kind="small" tone="bad">
            Down: it comes back at the party's next town service.
          </Text>
        ) : null}
        <FactLine label="Level" value={String(h.level)} />
        <FactLine label="Exp" value={next === undefined ? h.exp.toLocaleString('en-US') : `${h.exp.toLocaleString('en-US')} / ${next.toLocaleString('en-US')}`} />
        <FactLine label="HP" value={`${h.hp} / ${h.maxHp}`} />
        <FactLine label="SP" value={`${h.sp} / ${h.maxSp}`} />
        <FactLine label="Stats" value={homunculusStatsText(h.stats)} />
        <FactLine label="Intimacy" value={homunculusIntimacyText(h.intimacy)} />
        <FactLine label="Hunger" value={`${h.hunger} / 100`} />
        <FactLine label="Food" value={foodText(state, data, row?.foodItemId ?? null)} />
        {stop !== null ? (
          <Text kind="small" tone="bad">
            {stop}
          </Text>
        ) : null}
        {!h.evolved ? (
          <>
            <Text kind="small" tone="muted" style={{ marginTop: 6 }}>
              {`Evolving needs very high intimacy and a ${itemName(data, STONE_OF_SAGE_ITEM_ID)} (${owned(state, STONE_OF_SAGE_ITEM_ID)} in storage).`}
            </Text>
            <Button label="Evolve" onPress={() => setAsking(true)} style={{ marginTop: 4 }} testID="homunculus-evolve" />
          </>
        ) : null}
      </View>
      <Popup
        visible={asking}
        title="Evolve the homunculus?"
        onRequestClose={() => setAsking(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setAsking(false) },
          {
            label: 'Yes, evolve',
            onPress: () => {
              setAsking(false)
              send({ kind: 'evolveHomunculus', characterId: character.id })
            }
          }
        ]}
      >
        <Text>{`It uses one ${itemName(data, STONE_OF_SAGE_ITEM_ID)} and cannot be undone.`}</Text>
      </Popup>
    </Window>
  )
}
