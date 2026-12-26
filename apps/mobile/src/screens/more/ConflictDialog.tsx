import { useEffect, useState } from 'react'
import { useStore } from 'zustand'
import { offerText, overwriteText } from '../../online/online-messages.ts'
import type { OnlineSave } from '../../online/online-save.ts'
import type { OnlineMeta } from '../../online/sync-decision.ts'
import { useFreeMoment } from '../../ui/free-moment.ts'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'

interface ConflictProps {
  /** The online save "Save online" would replace; null: the dialog is closed. */
  remote: OnlineMeta | null
  nowMs: number
  onReplace: (remote: OnlineMeta) => void
  onCancel: () => void
}

/** Before "Save online" replaces an online save this device has not seen: "This will replace … [Replace] [Cancel]". */
export function ConflictDialog({ remote, nowMs, onReplace, onCancel }: ConflictProps) {
  return (
    <Popup
      visible={remote !== null}
      variant="b"
      title="Replace the online save?"
      onRequestClose={onCancel}
      buttons={[
        { label: 'Replace', onPress: () => remote !== null && onReplace(remote) },
        { label: 'Cancel', onPress: onCancel }
      ]}
    >
      {remote !== null ? <Text>{overwriteText(remote, nowMs)}</Text> : null}
    </Popup>
  )
}

/**
 * The offer when the online save is not the one this device descends from: at the start of the app, after signing in,
 * when the app comes back to the front, and when an automatic upload was refused for it. It waits while another window
 * is open. "Keep this device's" does not upload by itself: the next "Save online" asks before replacing.
 */
export function OnlineOfferDialog({ online }: { online: OnlineSave }) {
  const offer = useStore(online.status, (status) => status.offer)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const open = useFreeMoment(offer !== null)
  useEffect(() => {
    if (open) online.offerOpened()
    else setProblem(null)
  }, [open, online])
  const load = async (): Promise<void> => {
    setBusy(true)
    const result = await online.downloadNow()
    setBusy(false)
    setProblem(result.kind === 'failed' ? result.message : null)
  }
  const keep = (): void => {
    setProblem(null)
    online.dismissOffer()
  }
  return (
    <Popup
      visible={open}
      variant="b"
      title="Online save"
      onRequestClose={keep}
      buttons={[
        { label: 'Load online save', onPress: () => void load(), disabled: busy },
        { label: "Keep this device's", onPress: keep, disabled: busy }
      ]}
    >
      {offer !== null ? <Text>{offerText(offer.remote, offer.local, Date.now())}</Text> : null}
      {problem !== null ? <Text tone="bad">{problem}</Text> : null}
    </Popup>
  )
}
