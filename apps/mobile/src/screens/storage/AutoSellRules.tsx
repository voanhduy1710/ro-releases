import type { AutoSellRule } from '@ro-idle/game-core'
import { useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { AmountField } from './AmountField.tsx'
import { addedText, addRules, dropRule, parseKeep, ruleText, setKeep, ruleWarning } from './auto-sell-draft.ts'

const data = getGameData()

interface Props {
  visible: boolean
  onClose: () => void
  /** Item ids of the plain items the list shows now (search and filter applied) that may carry a rule. */
  candidates: readonly number[]
  /** The list's filter tab, for the warning before adding ("All" sells potions and materials too). */
  filterLabel: string
}

/**
 * Stage 4 Task 8: the auto-sell rules - what the storage keeps of a plain item, the rest sold the moment it arrives.
 * Each rule can be changed (tap it, type the amount, Set keep) or removed, and one button adds a rule for every plain
 * item the list shows now. No rule exists in a new game; cards and equipment are never sold by a rule.
 */
export function AutoSellRules({ visible, onClose, candidates, filterLabel }: Props) {
  const rules = useGame((store) => store.state.account.autoSellRules)
  const [keepText, setKeepText] = useState('0')
  const [picked, setPicked] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { note, send, say } = useSend()
  const keep = parseKeep(keepText)
  const fresh = candidates.filter((itemId) => !rules.some((rule) => rule.itemId === itemId))
  const save = (next: AutoSellRule[], success: string): boolean => send({ kind: 'setAutoSellRules', rules: next }, success)
  const close = (): void => {
    say(null)
    setPicked(null)
    setConfirming(false)
    onClose()
  }
  if (confirming && keep !== null) {
    const count = fresh.length
    const warning = ruleWarning(fresh, data, filterLabel)
    const add = (): void => {
      const result = addRules(rules, fresh, keep)
      setConfirming(false)
      if (result.added === 0) say({ text: addedText(result), good: false })
      else save(result.rules, addedText(result))
    }
    return (
      <Popup
        visible={visible}
        title="Add auto-sell rules?"
        onRequestClose={() => setConfirming(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setConfirming(false) },
          { label: `Add ${count}`, onPress: add }
        ]}
      >
        <View style={{ gap: 6 }}>
          <Text>
            {`${count} ${count === 1 ? 'item' : 'items'} from the ${filterLabel} list: keep ${keep.toLocaleString('en-US')} of each, and every drop above that is sold the moment it arrives, from now on.`}
          </Text>
          {warning !== null ? <Text tone="bad">{warning}</Text> : null}
        </View>
      </Popup>
    )
  }
  return (
    <Popup visible={visible} title="Auto-sell rules" onRequestClose={close} buttons={[{ label: 'Close', onPress: close }]}>
      <View style={{ gap: 6 }}>
        <Scroller style={{ flexGrow: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 260 }}>
          {rules.length === 0 ? <Text tone="muted">No rule: nothing is sold by itself.</Text> : null}
          {rules.map((rule, index) => (
            <ListRow
              key={rule.itemId}
              testID={`rule-${rule.itemId}`}
              title={ruleText(rule, data)}
              selected={picked === rule.itemId}
              last={index === rules.length - 1}
              onPress={() => {
                setPicked(rule.itemId)
                setKeepText(String(rule.keep))
              }}
              rightIsAction
              right={<Button label="Remove" minWidth={80} onPress={() => save(dropRule(rules, rule.itemId), 'Rule removed.')} testID={`drop-rule-${rule.itemId}`} />}
            />
          ))}
        </Scroller>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Text kind="label">Keep</Text>
          <AmountField value={keepText} onChangeText={setKeepText} invalid={keep === null} />
          {picked !== null ? (
            <Button
              label="Set keep"
              disabled={keep === null}
              onPress={() => keep !== null && save(setKeep(rules, picked, keep), 'Rule changed.')}
              style={{ flex: 1 }}
              testID="set-keep"
            />
          ) : null}
        </View>
        <Button
          label={
            fresh.length === 0 || keep === null
              ? 'No new item in this list'
              : `Add a rule for the ${fresh.length === 1 ? 'item' : `${fresh.length} items`} this list shows (keep ${keep.toLocaleString('en-US')})`
          }
          disabled={fresh.length === 0 || keep === null}
          onPress={() => setConfirming(true)}
          testID="add-filter-rules"
        />
        <Text kind="small" tone="muted">
          The list's search and filter choose the items; cards and equipment never get a rule. Above the keep amount, new loot is sold to an NPC as it arrives.
        </Text>
        <NoteLine note={note} />
      </View>
    </Popup>
  )
}
