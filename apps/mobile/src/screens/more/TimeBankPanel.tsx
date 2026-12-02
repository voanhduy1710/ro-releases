import { useState } from 'react'
import { View } from 'react-native'
import { tuning } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { durationText } from '../../store/away.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'

export function TimeBankPanel() {
  const balance = useGame(s => s.state.account.timeBank?.balanceMs ?? 0)
  const [busy, setBusy] = useState(false)
  const { note, send } = useSend()
  const spend = (ms: number): void => {
    setBusy(true)
    setTimeout(() => { try { send({ kind: 'spendTimeBank', ms }) } finally { setBusy(false) } }, 0)
  }
  return <Window title="Time bank">
    <View style={{ gap: 5 }}>
      <Text>Balance: {durationText(balance)}</Text>
      {tuning.offlineBank.enabled ? <>
        <Text kind="small">Cap {durationText(tuning.offlineBank.capMs)} · {tuning.offlineBank.playedCreditPercent}% of active play time banked · {tuning.offlineBank.rewardPercent}% exp and zeny on banked time. Normal offline progress stays unchanged.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {tuning.offlineBankSpendChoicesMs.map(ms => <Button key={ms} label={`Spend ${durationText(ms)}`} disabled={busy || balance < ms} onPress={() => spend(ms)} />)}
          <Button label={busy ? 'Calculating…' : 'Spend all'} disabled={busy || balance <= 0} onPress={() => spend(Math.min(balance, tuning.offlineBank.capMs))} />
        </View>
      </> : <Text kind="small" tone="muted">Time bank is off. Its proposed rates are awaiting the owner's approval.</Text>}
      <NoteLine note={note} />
    </View>
  </Window>
}
