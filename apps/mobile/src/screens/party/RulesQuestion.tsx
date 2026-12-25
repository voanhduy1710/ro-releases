import { presetRuleChanges, type Command } from '@ro-idle/game-core'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { gameStore } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { spacing } from '../../ui/theme.ts'

type ApplyPreset = Extract<Command, { kind: 'applyLoadout' | 'applySavedParty' }>

interface Pending {
  command: ApplyPreset
  names: string[]
  then: (command: ApplyPreset) => void
}

/** "Ann", "Ann and Bob", "Ann, Bob and Cid". */
const listed = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/**
 * A saved set may hold skill rules. `ask` runs `then` at once when putting the set on changes nobody's rules, and
 * otherwise first asks, naming everybody whose rules would change: use the saved rules, keep the rules of now, or
 * cancel. One question for a whole saved party. `popup` is to be rendered by the screen.
 */
export function useRulesQuestion(): { ask: (command: ApplyPreset, then: (command: ApplyPreset) => void) => void; popup: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null)
  const ask = (command: ApplyPreset, then: (command: ApplyPreset) => void): void => {
    const { state, data } = gameStore.getState()
    const changed = presetRuleChanges(state, data, command)
    if (changed.length === 0) then(command)
    else setPending({ command, names: changed.map((id) => state.characters[id]?.name ?? id), then })
  }
  const answer = (keepRules: boolean): void => {
    const asked = pending
    setPending(null)
    asked?.then({ ...asked.command, keepRules })
  }
  const popup = (
    <Popup visible={pending !== null} title="Replace the skill rules?" onRequestClose={() => setPending(null)} buttons={[{ label: 'Cancel', onPress: () => setPending(null) }]}>
      <View style={{ gap: spacing.md }}>
        <Text>
          {pending === null ? '' : `${pending.command.name} was saved with other skill rules than ${listed(pending.names)} ${pending.names.length > 1 ? 'have' : 'has'} now. With the saved rules, the rules of now are lost.`}
        </Text>
        <Button label="Equip, keep the rules of now" onPress={() => answer(true)} />
        <Button label="Equip, use the saved rules" onPress={() => answer(false)} />
      </View>
    </Popup>
  )
  return { ask, popup }
}
