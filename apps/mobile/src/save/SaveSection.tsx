import { useState } from 'react'
import { View } from 'react-native'
import { Button } from '../ui/Button.tsx'
import { Text } from '../ui/Text.tsx'
import { Window } from '../ui/Window.tsx'
import { localSave, saveNow, useSaveStatus } from './app-save.ts'
import { ExportDialog } from './ExportDialog.tsx'
import { ImportDialog } from './ImportDialog.tsx'

type Note = { text: string; tone: 'good' | 'bad' }

/**
 * The save part of the More screen: when the game was last saved, and the buttons Save now, Export and Import
 * with their dialogs. It needs no props; put it in the screen's column as it is.
 */
export function SaveSection() {
  const lastSavedAt = useSaveStatus((status) => status.lastSavedAtWallMs)
  const problem = useSaveStatus((status) => status.lastProblem)
  const canUndoImport = useSaveStatus((status) => status.canUndoImport)
  const [note, setNote] = useState<Note | null>(null)
  const [busy, setBusy] = useState(false)
  const [exported, setExported] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  /** Runs one button's action with the buttons off, then shows what came of it. */
  const run = async (action: () => Promise<Note | null>): Promise<void> => {
    setBusy(true)
    setNote(null)
    setNote(await action())
    setBusy(false)
  }
  const save = (): Promise<void> =>
    run(async () => {
      const result = await saveNow()
      if (result.kind === 'saved' || result.kind === 'unchanged') return { text: 'Saved.', tone: 'good' }
      return { text: result.kind === 'notNow' ? result.why : 'The game could not be saved.', tone: 'bad' }
    })
  const exportSave = (): Promise<void> =>
    run(async () => {
      const result = await localSave.exportSave()
      if (!result.ok) return { text: result.message, tone: 'bad' }
      setExported(result.text)
      return null
    })
  const undoImport = (): Promise<void> =>
    run(async () => {
      const result = await localSave.undoImport()
      return result.ok ? { text: 'The game from before the import is back.', tone: 'good' } : { text: result.message, tone: 'bad' }
    })

  return (
    <Window title="Save">
      <View style={{ gap: 8 }}>
        <View testID="save-last">
          <Text>{lastSavedAt === null ? 'Not saved yet.' : `Last saved at ${new Date(lastSavedAt).toLocaleTimeString()}.`}</Text>
          <Text kind="small" tone="muted">
            The game saves itself every minute and when you leave the app.
          </Text>
        </View>
        {problem !== null ? <Text tone="bad">{problem}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Save now" onPress={() => void save()} disabled={busy} style={{ flex: 1 }} testID="save-now" />
          <Button label="Export" onPress={() => void exportSave()} disabled={busy} style={{ flex: 1 }} testID="save-export" />
          <Button label="Import" onPress={() => setImporting(true)} disabled={busy} style={{ flex: 1 }} testID="save-import" />
        </View>
        {canUndoImport ? <Button label="Undo the last import" onPress={() => void undoImport()} disabled={busy} testID="save-undo-import" /> : null}
        {note !== null ? (
          <View testID="save-note">
            <Text tone={note.tone}>{note.text}</Text>
          </View>
        ) : null}
      </View>
      <ExportDialog text={exported} onClose={() => setExported(null)} />
      <ImportDialog
        visible={importing}
        onClose={(imported) => {
          setImporting(false)
          if (imported) setNote({ text: 'The imported game is loaded. The game it replaced is kept: "Undo the last import" brings it back.', tone: 'good' })
        }}
      />
    </Window>
  )
}
