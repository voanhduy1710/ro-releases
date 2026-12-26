import { useStore } from 'zustand'
import { STOP_TEXTS } from '../../online/online-messages.ts'
import type { OnlineSave } from '../../online/online-save.ts'
import { useFreeMoment } from '../../ui/free-moment.ts'
import { useOpenMore } from '../../ui/more-target.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'

/**
 * Says once that the game is no longer saved online by itself, and why. It waits while another window is open; after it
 * is closed, the mark on the More tab stays until online saving works again.
 */
export function OnlineStopDialog({ online }: { online: OnlineSave }) {
  const stop = useStore(online.status, (status) => status.stop)
  const openMore = useOpenMore()
  const open = useFreeMoment(stop !== null && !stop.told)
  return (
    <Popup
      visible={open}
      variant="b"
      title="Online saving has stopped"
      onRequestClose={online.stopTold}
      buttons={[
        {
          label: 'Open More',
          onPress: () => {
            online.stopTold()
            openMore('online')
          }
        },
        { label: 'Close', onPress: online.stopTold }
      ]}
    >
      {stop !== null ? <Text>{STOP_TEXTS[stop.kind]}</Text> : null}
    </Popup>
  )
}
