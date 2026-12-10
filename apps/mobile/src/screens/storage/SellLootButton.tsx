import type { Command } from '@ro-idle/game-core'
import { useState } from 'react'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { sellManyCommand, type SellPlan } from './bulk-sell.ts'

const zeny = (amount: number): string => `${amount.toLocaleString('en-US')} z`
const items = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`

interface Props {
  /** `lootPlan` of the storage as the (throttled) screen has it. */
  plan: SellPlan
}

/**
 * One tap sells the loot (Task 5.3): misc stacks only, never cards, equipment, refined or carded gear or what a job
 * goal still needs (`lootPlan` decides). One confirm with the count and total, then one `sellMany` and a toast. With
 * nothing to sell the button stays, disabled, with the reason.
 */
export function SellLootButton({ plan }: Props) {
  // The sale as confirmed: a drop while the popup is open does not change what is sold.
  const [confirmed, setConfirmed] = useState<{ command: Command; items: number; zeny: number } | null>(null)
  const command = sellManyCommand(plan, false)
  const sell = (): void => {
    if (confirmed === null) return
    setConfirmed(null)
    const before = gameStore.getState().state.account.zeny
    const error = dispatch(confirmed.command)
    if (error !== null) {
      showToast(error.message, 'bad')
      return
    }
    showToast(`Sold ${items(confirmed.items)} for ${zeny(gameStore.getState().state.account.zeny - before)}`, 'good')
  }
  return (
    <>
      <Button
        label={command === null ? 'Sell loot · Nothing to sell' : `Sell loot · ${zeny(plan.zeny)}`}
        disabled={command === null}
        onPress={() => { if (command !== null) setConfirmed({ command, items: plan.items, zeny: plan.zeny }) }}
        accessibilityHint={command === null ? 'Nothing to sell' : 'Sells misc loot; cards, equipment and job items are kept'}
        testID="sell-loot"
      />
      <Popup
        visible={confirmed !== null}
        title="Sell loot?"
        onRequestClose={() => setConfirmed(null)}
        buttons={[
          { label: 'Cancel', onPress: () => setConfirmed(null) },
          { label: `Sell for ${zeny(confirmed?.zeny ?? 0)}`, onPress: sell }
        ]}
      >
        <Text testID="sell-loot-confirm">
          {`Sell ${items(confirmed?.items ?? 0)} for ${zeny(confirmed?.zeny ?? 0)}? Cards, equipment and items a job still needs are kept.`}
        </Text>
      </Popup>
    </>
  )
}
