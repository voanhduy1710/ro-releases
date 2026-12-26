import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Button } from '../ui/Button.tsx'
import { Text } from '../ui/Text.tsx'
import { Window } from '../ui/Window.tsx'
import { Popup } from '../ui/Popup.tsx'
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
  const [exported, setExported] = useState<{ text: string; note?: string } | null>(null)
  const [importing, setImporting] = useState(false)
  const [backup, setBackup] = useState<string | null>(null)
  const [loadBackup, setLoadBackup] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void localSave.backupText().then((text) => { if (alive) setBackup(text) })
    return () => { alive = false }
  }, [lastSavedAt, canUndoImport])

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
      setExported(result)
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
          <Button label="Save" onPress={() => void save()} disabled={busy} style={{ flex: 1 }} testID="save-now" />
          <Button label="Export" onPress={() => void exportSave()} disabled={busy} style={{ flex: 1 }} testID="save-export" />
          <Button label="Load" onPress={() => setImporting(true)} disabled={busy} style={{ flex: 1 }} testID="save-import" />
        </View>
        {canUndoImport ? <Button label="Undo the last import" onPress={() => void undoImport()} disabled={busy} testID="save-undo-import" /> : null}
        {backup !== null ? <Button label="Load Backup" onPress={() => setLoadBackup(backup)} disabled={busy} testID="load-backup" /> : null}
        {note !== null ? (
          <View testID="save-note">
            <Text tone={note.tone}>{note.text}</Text>
          </View>
        ) : null}
      </View>
      <ExportDialog text={exported?.text ?? null} note={exported?.note ?? null} onClose={() => setExported(null)} />
      <Popup visible={loadBackup !== null} title="Load Backup?" onRequestClose={() => setLoadBackup(null)} buttons={[
        { label: 'Cancel', onPress: () => setLoadBackup(null) },
        { label: 'Load', disabled: busy || loadBackup === null, onPress: () => {
          setLoadBackup(null)
          if (loadBackup !== null) void run(async () => {
            const result = await localSave.importSaveText(loadBackup)
            return result.ok ? { text: 'Backup loaded. The game it replaced is kept for undo.', tone: 'good' } : { text: result.message, tone: 'bad' }
          })
        } }
      ]}><Text>This replaces the running game with a local backup. Your current game is saved first and kept for undo.</Text></Popup>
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
