import { useState } from 'react'
import { dispatch, gameStore } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { boundedStacks, CHANGED_TEXT, sellManyCommand, type SellPlan } from './bulk-sell.ts'
import { zeny } from './storage-rows.ts'

const items = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`

interface Props {
  /** `lootPlan` of the storage as the (throttled) screen has it. */
  plan: SellPlan
  /** The plan worked out from the state as it is now (storage, prices, job keeps), at the tap that sells. */
  replan: () => SellPlan
}

/**
 * One tap sells the loot (Task 5.3): misc stacks only, never cards, equipment, refined or carded gear, refine ores,
 * supplies the game takes from storage or what a next job asks for (`lootPlan` decides). One confirm with the count and total, then one `sellMany` and a toast. With
 * nothing to sell the button stays, disabled, with the reason.
 */
export function SellLootButton({ plan, replan }: Props) {
  // The sale as confirmed: a drop while the popup is open never adds to what is sold.
  const [confirmed, setConfirmed] = useState<{ stacks: SellPlan['stacks']; items: number; zeny: number } | null>(null)
  const command = sellManyCommand(plan, false)
  const sell = (): void => {
    if (confirmed === null) return
    setConfirmed(null)
    // Per item the smaller of what was confirmed and what is loot now: a new drop sells nothing extra, a sale
    // elsewhere or a job keep that rose sells less. Nothing left: say so instead of selling.
    const stacks = boundedStacks(confirmed.stacks, replan().stacks)
    if (stacks.length === 0) {
      showToast(CHANGED_TEXT, 'bad')
      return
    }
    const before = gameStore.getState().state.account.zeny
    const error = dispatch({ kind: 'sellMany', stacks, pieceIds: [] })
    if (error !== null) {
      showToast(error.message, 'bad')
      return
    }
    const sold = stacks.reduce((sum, stack) => sum + stack.amount, 0)
    showToast(`Sold ${items(sold)} for ${zeny(gameStore.getState().state.account.zeny - before)}`, 'good')
  }
  return (
    <>
      <Button
        label={command === null ? 'Sell loot · Nothing to sell' : `Sell loot · ${zeny(plan.zeny)}`}
        disabled={command === null}
        onPress={() => { if (command !== null) setConfirmed({ stacks: plan.stacks, items: plan.items, zeny: plan.zeny }) }}
        accessibilityHint={command === null ? 'Nothing to sell' : 'Sells misc loot. Cards, equipment, refine ores, supplies your characters use and what a next job asks for are kept.'}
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
          {`Sell ${items(confirmed?.items ?? 0)} for ${zeny(confirmed?.zeny ?? 0)}? Cards, equipment, refine ores, supplies your characters use and what a next job asks for are kept.`}
        </Text>
      </Popup>
    </>
  )
}
