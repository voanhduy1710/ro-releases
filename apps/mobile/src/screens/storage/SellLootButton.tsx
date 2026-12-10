import type { Command } from '@ro-idle/game-core'
import { useState } from 'react'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { CHANGED_TEXT, sellManyCommand, type SellPlan } from './bulk-sell.ts'
import { zeny } from './storage-rows.ts'

const items = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`

interface Props {
  /** `lootPlan` of the storage as the (throttled) screen has it. */
  plan: SellPlan
  /** The same plan worked out from the storage as it is now, at the tap that sells. */
  replan: () => SellPlan
}

/**
 * One tap sells the loot (Task 5.3): misc stacks only, never cards, equipment, refined or carded gear or what a job
 * goal still needs (`lootPlan` decides). One confirm with the count and total, then one `sellMany` and a toast. With
 * nothing to sell the button stays, disabled, with the reason.
 */
export function SellLootButton({ plan, replan }: Props) {
  // The sale as confirmed: a drop while the popup is open does not change what is sold.
  const [confirmed, setConfirmed] = useState<{ command: Command; items: number; zeny: number } | null>(null)
  const command = sellManyCommand(plan, false)
  const sell = (): void => {
    if (confirmed === null) return
    setConfirmed(null)
    // A drop, a sale or a price change since the confirm opened: say so instead of selling something else.
    if (replan().zeny !== confirmed.zeny) {
      showToast(CHANGED_TEXT, 'bad')
      return
    }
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
        accessibilityHint={command === null ? 'Nothing to sell' : 'Sells misc loot; cards, equipment, refine ores and job items are kept'}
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
          {`Sell ${items(confirmed?.items ?? 0)} for ${zeny(confirmed?.zeny ?? 0)}? Cards, equipment, refine ores and what a next job asks for are kept.`}
        </Text>
      </Popup>
    </>
  )
}
