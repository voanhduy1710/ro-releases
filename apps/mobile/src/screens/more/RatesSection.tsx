import { View } from 'react-native'
import { useStore } from 'zustand'
import type { StoreApi } from 'zustand/vanilla'
import type { RatesStatus } from '../../online/rates-sync.ts'
import { useGame } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { ratesNote, rateText } from './rates-model.ts'

/** One rate, read-only. */
function RateRow({ label, percent }: { label: string; percent: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} testID={`rate-${label}`}>
      <View style={{ flex: 1 }}>
        <Text kind="heading">{label}</Text>
        <Text kind="small" tone="muted">
          {percent}% of the real rate
        </Text>
      </View>
      <View style={{ minWidth: 60, alignItems: 'flex-end' }}>
        <Text kind="number">{rateText(percent)}</Text>
      </View>
    </View>
  )
}

/**
 * The exp and drop rates the game uses, read-only: the game owner sets them for everyone in the online database
 * (`public.ragnarok_game_settings`), and the app applies them (`online/rates-sync.ts`).
 */
export function RatesSection({ status }: { status: StoreApi<RatesStatus> }) {
  const settings = useGame((store) => store.state.settings)
  const { readAtMs, problem } = useStore(status)
  return (
    <Window title="Rates">
      <View style={{ gap: 10 }}>
        <RateRow label="Exp" percent={settings.expRate} />
        <RateRow label="Drops" percent={settings.dropRate} />
        <View testID="rates-note">
          <Text kind="small" tone="muted">
            {ratesNote(settings.ratesFrom, readAtMs, problem, Date.now())}
          </Text>
        </View>
      </View>
    </Window>
  )
}
