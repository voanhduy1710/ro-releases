import { useState } from 'react'
import type { PartyId } from '@ro-idle/game-core'
import type { StyleProp, ViewStyle } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { sendLosesFight } from '../party/party-rows.ts'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { CityWarp } from './CityWarp.tsx'
import { townAction } from './town-view.ts'

interface Props {
  partyId: PartyId
  label?: string
  testID?: string
  /** Shows why the button is off as a muted line (default); a parent that has its own reason line turns it off. */
  showReason?: boolean
  /** Passed on to the button, e.g. the Fight action row's height. */
  style?: StyleProp<ViewStyle>
}

/**
 * One way to a town for a party: in a town it opens the Kafra city list, in a field (or on the way to one) it sends the
 * party to its home town after the usual lost-fight confirmation, and when it is there already the button is off and
 * says why.
 */
export function TownButton({ partyId, label = 'Town', testID = 'town', showReason = true, style }: Props) {
  const [open, setOpen] = useState(false)
  // Whole minutes are enough for the travel state; everything else changes the party object itself.
  useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const party = useGame((store) => store.state.parties[partyId])
  const data = useGame((store) => store.data)
  const confirm = useSendConfirm()
  const action = townAction(gameStore.getState().state, data, partyId)
  const press = (): void => {
    if (action.kind === 'cityList') setOpen(true)
    else if (action.kind === 'home') {
      const send = (): void => {
        dispatch({ kind: 'setPartyMap', partyId, map: null })
      }
      confirm.ask(`Sending ${party?.name ?? partyId} to ${mapPlaceName(action.town)}`, sendLosesFight(party, null), send)
    }
  }
  return (
    <>
      <Button
        label={label}
        minWidth={64}
        disabled={action.kind === 'none'}
        {...(action.kind === 'none' ? { accessibilityHint: action.reason } : {})}
        onPress={press}
        testID={testID}
        {...(style === undefined ? {} : { style })}
      />
      {action.kind === 'none' && showReason ? (
        <Text kind="small" tone="muted" numberOfLines={1}>
          {action.reason}
        </Text>
      ) : null}
      <CityWarp partyId={partyId} open={open} onClose={() => setOpen(false)} />
      {confirm.popup}
    </>
  )
}
