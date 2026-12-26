import * as Clipboard from 'expo-clipboard'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Popup } from '../ui/Popup.tsx'
import { Text } from '../ui/Text.tsx'
import { SaveTextBox } from './SaveTextBox.tsx'

interface Props {
  /** The save text to hand out; null keeps the dialog closed. */
  text: string | null
  title?: string
  /** What the text is, when it is not simply the game just saved. */
  note?: string | null
  onClose: () => void
}

/**
 * Shows a save text and copies it to the clipboard. The text stays on screen, selectable, because copying can
 * be refused (a browser without clipboard permission): then the player copies it by hand.
 */
export function ExportDialog({ text, title = 'Export the save', note = null, onClose }: Props) {
  const [copied, setCopied] = useState<boolean | null>(null)

  const copy = (what: string): void => {
    Clipboard.setStringAsync(what).then(setCopied, () => setCopied(false))
  }
  useEffect(() => {
    setCopied(null)
    if (text !== null) copy(text)
  }, [text])

  return (
    <Popup
      visible={text !== null}
      title={title}
      onRequestClose={onClose}
      buttons={[
        { label: 'Copy again', onPress: () => text !== null && copy(text) },
        { label: 'Close', onPress: onClose }
      ]}
    >
      <View style={{ gap: 8 }}>
        {note !== null ? <Text testID="export-note">{note}</Text> : null}
        <SaveTextBox testID="export-text" value={text ?? ''} />
        <Text tone={copied === false ? 'bad' : 'muted'} kind="small">
          {copied === false
            ? 'The text could not be copied for you. Select all of it in the box and copy it by hand.'
            : `${(text ?? '').length.toLocaleString()} characters${copied ? ', copied to the clipboard' : ''}. Keep the whole text: a save with a part missing cannot be loaded.`}
        </Text>
      </View>
    </Popup>
  )
}
