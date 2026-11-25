import { useState } from 'react'
import { Popup, type PopupButton } from '../ui/Popup.tsx'
import { Text } from '../ui/Text.tsx'
import { localSave, useSaveStatus } from './app-save.ts'
import { ExportDialog } from './ExportDialog.tsx'
import { saveStatus } from './save-status.ts'

const BLOCKED_TEXT = {
  newerVersion:
    'The save on this device was made by a newer version of the game, which this version cannot read. It has not been changed, and nothing will be saved over it. Install the newest version of the game to play on.',
  unreadable:
    'The save on this device could not be read, and neither could its backups. Nothing has been changed. You can copy the save text to keep it somewhere safe. Starting a new game moves the old save and its backups aside, each to a file of its own; none of them is deleted or written over.'
} as const

/**
 * What the save has to tell the player at the start, over any screen: that the game was loaded from an older
 * save, or that the save cannot be used at all. The second cannot be closed: nothing runs or is saved until
 * the player has chosen (or, for a newer save, updated the game). Used once, by the root layout.
 */
export function SaveNotices() {
  const blocked = useSaveStatus((status) => (status.phase === 'blocked' ? status.blocked : null))
  const loadNotice = useSaveStatus((status) => status.loadNotice)
  const [saveText, setSaveText] = useState<string | null>(null)

  if (blocked !== null) {
    const copy: PopupButton = { label: 'Copy save text', onPress: () => void localSave.blockedSaveText().then(setSaveText) }
    const newGame: PopupButton = { label: 'New game', onPress: () => localSave.startNewGame() }
    return (
      <>
        <Popup
          visible={saveText === null}
          title={blocked === 'newerVersion' ? 'Update the game' : 'The save cannot be read'}
          onRequestClose={() => undefined}
          buttons={blocked === 'unreadable' ? [copy, newGame] : [copy]}
        >
          <Text>{BLOCKED_TEXT[blocked]}</Text>
        </Popup>
        <ExportDialog text={saveText} title="The save on this device" onClose={() => setSaveText(null)} />
      </>
    )
  }
  if (loadNotice === null) return null
  const close = (): void => saveStatus.setState({ loadNotice: null })
  return (
    <Popup visible title="An older save was loaded" onRequestClose={close} buttons={[{ label: 'OK', onPress: close }]}>
      <Text>{loadNotice}</Text>
    </Popup>
  )
}
