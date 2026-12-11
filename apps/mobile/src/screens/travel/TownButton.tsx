import { useState } from 'react'
import type { PartyId } from '@ro-idle/game-core'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { mapPlaceName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'
import { partyLabel, sendLosesFight } from '../party/party-rows.ts'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { CityWarp } from './CityWarp.tsx'
import { townAction, type TownAction } from './town-view.ts'

const SEP = '\u0001'

interface Props {
  partyId: PartyId
  label?: string
  testID?: string
  /** Shows why the button is off as a muted line (default); a parent that has its own reason line turns it off. */
  showReason?: boolean
  /** Phase 2 fix 8: no standing line; a tap on the button while it is off says why in a toast instead. */
  reasonOnTap?: boolean
  /** Passed on to the button, e.g. the Fight action row's height. */
  style?: StyleProp<ViewStyle>
  /** Runs after the party was sent home or warped to a city (the Fight map sheet closes then, Task 3.3). */
  onSent?: () => void
}

/**
 * One way to a town for a party: in a town it opens the Kafra city list, in a field (or on the way to one) it sends the
 * party to its home town after the usual lost-fight confirmation, and when it is there already the button is off and
 * says why.
 */
export function TownButton({ partyId, label = 'Town', testID = 'town', showReason = true, reasonOnTap = false, style, onSent }: Props) {
  const [open, setOpen] = useState(false)
  // What the button does, as one string: it draws again only when that changes, not on every tick of the party.
  const key = useGame((store) => {
    const action = townAction(store.state, store.data, partyId)
    return action.kind === 'cityList' ? 'cityList' : action.kind === 'home' ? `home${SEP}${action.town}` : `none${SEP}${action.reason}`
  })
  const confirm = useSendConfirm()
  const [kind = 'none', detail = ''] = key.split(SEP)
  const action: TownAction = kind === 'cityList' ? { kind: 'cityList' } : kind === 'home' ? { kind: 'home', town: detail } : { kind: 'none', reason: detail }
  const press = (): void => {
    if (action.kind === 'cityList') setOpen(true)
    else if (action.kind === 'home') {
      const send = (): void => {
        const refusal = dispatch({ kind: 'setPartyMap', partyId, map: null })
        if (refusal !== null) showToast(refusal.message, 'bad')
        else {
          showToast(`${partyLabel(gameStore.getState().state.parties[partyId])} is on its way to ${mapPlaceName(action.town)}`, 'good')
          onSent?.()
        }
      }
      // Read at the tap: the party's name and whether it is in a fight now.
      const party = gameStore.getState().state.parties[partyId]
      confirm.ask(`Sending ${party?.name ?? partyId} to ${mapPlaceName(action.town)}`, sendLosesFight(party, null), send)
    }
  }
  const button = (
    <Button
      label={label}
      minWidth={64}
      disabled={action.kind === 'none'}
      {...(action.kind === 'none' ? { accessibilityHint: action.reason } : {})}
      onPress={press}
      testID={testID}
      {...(style === undefined ? {} : { style })}
    />
  )
  // A disabled button takes no tap, so a clear cover over it catches the tap and tells why (screen readers get the hint).
  const reason = action.kind === 'none' ? action.reason : null
  return (
    <>
      {reasonOnTap && reason !== null ? (
        <View>
          {button}
          <Pressable accessible={false} focusable={false} aria-hidden onPress={() => showToast(reason)} style={StyleSheet.absoluteFill} testID={`${testID}-why`} />
        </View>
      ) : (
        button
      )}
      {action.kind === 'none' && showReason && !reasonOnTap ? (
        <Text kind="small" tone="muted" numberOfLines={1}>
          {action.reason}
        </Text>
      ) : null}
      {/* Mounted only while open: closed, it would follow the party on every tick for nothing. */}
      {open ? <CityWarp partyId={partyId} open onClose={() => setOpen(false)} {...(onSent === undefined ? {} : { onSent })} /> : null}
      {confirm.popup}
    </>
  )
}
