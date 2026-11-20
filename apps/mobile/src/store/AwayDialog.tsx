import { Popup } from '../ui/Popup.tsx'
import { Text } from '../ui/Text.tsx'
import { awayText } from './away.ts'
import { gameStore, useGame } from './use-game.ts'

/**
 * "While you were away": shown while time away is being made up, and afterwards until the player closes it.
 * It cannot be closed before the calculation is done.
 */
export function AwayDialog() {
  const away = useGame((store) => store.away)
  if (away === null) return null
  const close = (): void => {
    if (away.done) gameStore.getState().setAway(null)
  }
  return (
    <Popup visible title="While you were away" onRequestClose={close} buttons={[{ label: 'OK', onPress: close, disabled: !away.done }]}>
      <Text>{awayText(away)}</Text>
    </Popup>
  )
}
