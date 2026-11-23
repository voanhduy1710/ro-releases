import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { View } from 'react-native'
import { Button } from '../ui/Button.tsx'
import { Popup } from '../ui/Popup.tsx'
import { Text } from '../ui/Text.tsx'
import { localSave } from './app-save.ts'
import { SaveTextBox } from './SaveTextBox.tsx'

interface Props {
  visible: boolean
  /** Called when the dialog should go away; `imported` is true when the game was replaced. */
  onClose: (imported: boolean) => void
}

/**
 * Import: paste a save text and replace the game with it. The text is checked completely first; when it is
 * refused the dialog stays open, says why in plain words, and the running game is untouched.
 */
export function ImportDialog({ visible, onClose }: Props) {
  const [text, setText] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const close = (imported: boolean): void => {
    setText('')
    setRefusal(null)
    onClose(imported)
  }
  const paste = async (): Promise<void> => {
    try {
      setText(await Clipboard.getStringAsync())
      setRefusal(null)
    } catch {
      setRefusal('The clipboard could not be read. Paste the text into the box by hand.')
    }
  }
  const load = async (): Promise<void> => {
    setBusy(true)
    const result = await localSave.importSaveText(text)
    setBusy(false)
    if (result.ok) close(true)
    else setRefusal(`${result.message} Your game was not changed.`)
  }

  return (
    <Popup
      visible={visible}
      title="Import a save"
      onRequestClose={() => close(false)}
      buttons={[
        { label: 'Cancel', onPress: () => close(false) },
        { label: 'Load it', onPress: () => void load(), disabled: busy || text.trim().length === 0 }
      ]}
    >
      <View style={{ gap: 8 }}>
        <Text>Paste the exported text here. It replaces the game on this device; the game it replaces is kept and can be brought back.</Text>
        <SaveTextBox
          testID="import-text"
          value={text}
          onChangeText={(next) => {
            setText(next)
            setRefusal(null)
          }}
          placeholder="H4sI…"
        />
        <Button label="Paste from clipboard" onPress={() => void paste()} />
        {refusal !== null ? (
          <View testID="import-refusal">
            <Text tone="bad">{refusal}</Text>
          </View>
        ) : null}
      </View>
    </Popup>
  )
}
