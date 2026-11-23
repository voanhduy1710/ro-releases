import { View } from 'react-native'
import { dispatch, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { RATE_STEPS, rateText, stepRate } from './rates-model.ts'

/** One rate with its minus and plus buttons. */
function Stepper({ label, percent, onChange }: { label: string; percent: number; onChange: (percent: number) => void }) {
  const first = RATE_STEPS[0] ?? 1
  const last = RATE_STEPS[RATE_STEPS.length - 1] ?? percent
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text kind="heading">{label}</Text>
        <Text kind="small" tone="muted">
          {percent}% of the real rate
        </Text>
      </View>
      <Button label="-" minWidth={44} disabled={percent <= first} onPress={() => onChange(stepRate(percent, -1))} testID={`${label}-less`} />
      <View style={{ minWidth: 60, alignItems: 'center' }}>
        <Text kind="number">{rateText(percent)}</Text>
      </View>
      <Button label="+" minWidth={44} disabled={percent >= last} onPress={() => onChange(stepRate(percent, 1))} testID={`${label}-more`} />
    </View>
  )
}

/** The exp and drop rate settings. Each press sends one `setRates` with both numbers. */
export function RatesSection() {
  const expRate = useGame((store) => store.state.settings.expRate)
  const dropRate = useGame((store) => store.state.settings.dropRate)
  return (
    <Window title="Rates">
      <View style={{ gap: 10 }}>
        <Stepper label="Exp" percent={expRate} onChange={(next) => dispatch({ kind: 'setRates', expRate: next, dropRate })} />
        <Stepper label="Drops" percent={dropRate} onChange={(next) => dispatch({ kind: 'setRates', expRate, dropRate: next })} />
        <Text kind="small" tone="muted">
          100% is the real game. Raising it makes the idle game faster.
        </Text>
      </View>
    </Window>
  )
}
