import { useState, type ReactNode } from 'react'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { lossText, type FightRisk } from './party-rows.ts'

interface Pending {
  text: string
  then: () => void
}

/**
 * Sending a party to another map or home, or starting or calling off a boss hunt, loses the party's fight (the members
 * still standing die and pay the death penalty). `ask` runs `then` at once when no fight is at risk, and otherwise first
 * asks, naming the fight (`what`: "Sending Ann's party to Prontera"). `popup` is to be rendered by the screen.
 */
export function useSendConfirm(): { ask: (what: string, risk: FightRisk, then: () => void) => void; popup: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null)
  const ask = (what: string, risk: FightRisk, then: () => void): void => {
    const text = lossText(what, risk)
    if (text === '') then()
    else setPending({ text, then })
  }
  const popup = (
    <Popup
      visible={pending !== null}
      title="Lose the fight?"
      onRequestClose={() => setPending(null)}
      buttons={[
        { label: 'Cancel', onPress: () => setPending(null) },
        {
          label: 'Send',
          onPress: () => {
            const run = pending?.then
            setPending(null)
            run?.()
          }
        }
      ]}
    >
      <Text tone="bad">{pending === null ? '' : pending.text}</Text>
    </Popup>
  )
  return { ask, popup }
}
