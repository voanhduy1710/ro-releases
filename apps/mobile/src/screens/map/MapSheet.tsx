import { memo, useEffect, useState } from 'react'
import { partyLabel } from '../party/party-rows.ts'
import type { PartyId } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Sheet } from '../../ui/Sheet.tsx'
import { MapScreen } from './MapScreen.tsx'

interface Props {
  visible: boolean
  /** The party to send; read when the sheet opens and kept while it is open. */
  partyId: PartyId
  onClose: () => void
}

/**
 * Task 3.3: the map picker as a full-height bottom sheet, "Where should <party> go?": Town and Roam rows, search,
 * chips, the map list and its detail sheet (MapScreen's body). The party is fixed when the sheet opens (Review Focus 1):
 * watching another party meanwhile does not move the sheet to it, and Go here sends the party it was opened for. It
 * closes by itself after a party was sent and when its party is gone. It reads only the party's name, so the fight's
 * ticks do not draw it again.
 */
export const MapSheet = memo(function MapSheet({ visible, partyId, onClose }: Props) {
  const [held, setHeld] = useState<PartyId | null>(null)
  // Captured during render, so the first frame of an open sheet already shows the right party.
  // Setting state during render is intentional here (React's "adjust state on prop change" pattern), not a bug.
  if (visible && held === null) setHeld(partyId)
  if (!visible && held !== null) setHeld(null)
  const id = held ?? partyId
  const name = useGame((store) => (visible && store.state.parties[id] !== undefined ? partyLabel(store.state.parties[id]) : ''))
  const shown = visible && name !== ''
  useEffect(() => {
    if (visible && name === '') onClose()
  }, [visible, name, onClose])
  return (
    // The map list scrolls by itself: inside the sheet's scroll box it would draw every map at once.
    <Sheet visible={shown} height="full" scrolls={false} title={`Where should ${name} go?`} onRequestClose={onClose} testID="map-sheet">
      {shown ? <MapScreen partyId={id} onSent={onClose} inSheet /> : null}
    </Sheet>
  )
})
