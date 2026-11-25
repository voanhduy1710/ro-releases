import { useState } from 'react'
import { View } from 'react-native'
import { useStore } from 'zustand'
import { clockText, madeOn } from '../../online/online-messages.ts'
import type { OnlineSave } from '../../online/online-save.ts'
import type { OnlineMeta } from '../../online/sync-decision.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { ConflictDialog } from './ConflictDialog.tsx'
import { LoginDialog } from './LoginDialog.tsx'

type Note = { text: string; tone: 'good' | 'bad' }

/**
 * More → Online save: sign in and out, "Save online", "Load online", the online save's time and device, and one
 * status line. Every failure is a line here; the game keeps running whatever happens.
 */
export function OnlineSaveSection({ online }: { online: OnlineSave }) {
  const status = useStore(online.status)
  const [loggingIn, setLoggingIn] = useState(false)
  const [confirmLoad, setConfirmLoad] = useState(false)
  const [overwrite, setOverwrite] = useState<OnlineMeta | null>(null)
  const [note, setNote] = useState<Note | null>(null)

  if (!status.configured) {
    return (
      <Window variant="b" title="Online save">
        <View testID="online-not-set-up">
          <Text>Online save is not set up in this build.</Text>
          <Text kind="small" tone="muted">
            The game is saved on this device as always.
          </Text>
        </View>
      </Window>
    )
  }

  const save = async (force?: { overwriteRevision: number }): Promise<void> => {
    setNote(null)
    const result = await online.uploadNow(force)
    if (result.kind === 'uploaded') setNote({ text: 'Saved online.', tone: 'good' })
    else if (result.kind === 'confirmOverwrite') setOverwrite(result.remote)
    else setNote({ text: result.message, tone: 'bad' })
  }
  const load = async (): Promise<void> => {
    setConfirmLoad(false)
    setNote(null)
    const result = await online.downloadNow()
    setNote(result.kind === 'loaded' ? { text: 'The online save is loaded. The game it replaced is kept on this device as a backup.', tone: 'good' } : { text: result.message, tone: 'bad' })
  }

  const now = Date.now()
  const remote = status.remote
  return (
    <Window variant="b" title="Online save">
      {status.signedIn === null ? (
        <ListRow
          testID="online-sign-in"
          title="Sign in"
          subtitle="One save for the phone and the exe"
          onPress={() => setLoggingIn(true)}
          disabled={status.busy}
          last
        />
      ) : (
        <View style={{ gap: 8 }}>
          <ListRow
            testID="online-account"
            title="Signed in"
            subtitle={status.signedIn.email}
            rightIsAction
            right={<Button variant="b" label="Sign out" onPress={() => void online.signOut()} disabled={status.busy} testID="online-sign-out" />}
          />
          <ListRow
            testID="online-remote"
            title="Online save"
            subtitle={remote === null ? 'None seen yet' : `${madeOn(remote, now)} · ${remote.summary.characters} characters, total level ${remote.summary.totalBaseLevels}`}
            last
          />
          <Text kind="small" tone="muted">
            {status.lastUploadAtMs === null ? 'Not uploaded from this device yet.' : `Last upload from this device at ${clockText(status.lastUploadAtMs)}.`} Uploads by
            itself every 20 minutes and when you leave the app.
          </Text>
          {status.autoPaused !== null ? (
            <View testID="online-paused">
              <Text tone="bad">{status.autoPaused}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button variant="b" label="Save online" onPress={() => void save()} disabled={status.busy} style={{ flex: 1 }} testID="online-save" />
            <Button variant="b" label="Load online" onPress={() => setConfirmLoad(true)} disabled={status.busy} style={{ flex: 1 }} testID="online-load" />
          </View>
        </View>
      )}
      {status.statusLine !== null ? (
        <View testID="online-status-line" style={{ marginTop: 6 }}>
          <Text kind="small" tone="muted">
            {status.statusLine}
          </Text>
        </View>
      ) : null}
      {note !== null ? (
        <View testID="online-note" style={{ marginTop: 6 }}>
          <Text tone={note.tone}>{note.text}</Text>
        </View>
      ) : null}

      <LoginDialog visible={loggingIn} online={online} onClose={() => setLoggingIn(false)} />
      <ConflictDialog
        remote={overwrite}
        nowMs={now}
        onCancel={() => setOverwrite(null)}
        onReplace={(replaced) => {
          setOverwrite(null)
          void save({ overwriteRevision: replaced.revision })
        }}
      />
      <Popup
        visible={confirmLoad}
        variant="b"
        title="Load the online save?"
        onRequestClose={() => setConfirmLoad(false)}
        buttons={[
          { label: 'Load', onPress: () => void load() },
          { label: 'Cancel', onPress: () => setConfirmLoad(false) }
        ]}
      >
        <Text>The online save replaces the game on this device. The game it replaces is kept on this device as a backup.</Text>
      </Popup>
    </Window>
  )
}
