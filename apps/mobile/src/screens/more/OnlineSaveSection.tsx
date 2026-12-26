import { useState } from 'react'
import { View } from 'react-native'
import { useStore } from 'zustand'
import { madeOn, STOP_TEXTS } from '../../online/online-messages.ts'
import { onlineState, type OnlineDoing, type OnlineSave, type OnlineState } from '../../online/online-save.ts'
import { clockText } from '../../save/when-text.ts'
import type { OnlineMeta } from '../../online/sync-decision.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { ConflictDialog } from './ConflictDialog.tsx'
import { LoginDialog, type LoginMode } from './LoginDialog.tsx'

/** `untilAfter`: the note is true only while the online save is still this revision ("try again in a minute"). */
type Note = { text: string; tone: 'good' | 'bad' | 'muted'; untilAfter?: number }

const DOING: Record<OnlineDoing, string> = {
  resetting: 'Resetting this device…',
  signingIn: 'Signing in…',
  signingUp: 'Making the account…',
  signingOut: 'Signing out…',
  saving: 'Saving online…',
  loading: 'Loading the online save…'
}

/** The one line on top: signed out, working, synced at, conflict, not synced yet. */
export function stateText(state: OnlineState, nowMs: number): { text: string; tone: 'good' | 'bad' | 'muted' } {
  switch (state.kind) {
    case 'notSetUp':
      return { text: 'Online save is not set up in this build.', tone: 'muted' }
    case 'signedOut':
      return { text: 'Signed out. The game is saved on this device only.', tone: 'muted' }
    case 'working':
      return { text: DOING[state.doing], tone: 'muted' }
    case 'conflict':
      return { text: `Conflict: the online save (${madeOn(state.remote, nowMs)}) and this device have both changed. Choose which to keep.`, tone: 'bad' }
    case 'synced':
      return { text: `Synced at ${clockText(state.atMs)}.`, tone: 'good' }
    case 'notSynced':
      return { text: 'Signed in. Not synced yet.', tone: 'muted' }
  }
}

/**
 * More → Online save: make an account or sign in, sign out, "Save online", "Load online", the online save's time
 * and device, one state line on top and one status line. A conflict is never settled by itself: the player picks
 * "Keep online" (load it) or "Keep this device's" (replace it). The game keeps running whatever happens.
 */
export function OnlineSaveSection({ online }: { online: OnlineSave }) {
  const status = useStore(online.status)
  const [login, setLogin] = useState<LoginMode | null>(null)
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
    else if (result.kind === 'tooSoon') {
      const revision = online.status.getState().remote?.revision
      setNote({ text: result.message, tone: 'muted', ...(revision !== undefined && { untilAfter: revision }) })
    } else setNote({ text: result.message, tone: 'bad' })
  }
  const load = async (): Promise<void> => {
    setConfirmLoad(false)
    setNote(null)
    const result = await online.downloadNow()
    setNote(result.kind === 'loaded' ? { text: 'The online save is loaded. The game it replaced is kept on this device as a backup.', tone: 'good' } : { text: result.message, tone: 'bad' })
  }

  const now = Date.now()
  const remote = status.remote
  const state = onlineState(status)
  const headline = stateText(state, now)
  // After a restart the pause itself is gone (one more try is made), but not what stopped the online save.
  const paused = status.autoPaused ?? (status.stop === null ? null : STOP_TEXTS[status.stop.kind])
  return (
    <Window variant="b" title="Online save">
      <View testID="online-state" style={{ marginBottom: 6 }}>
        <Text tone={headline.tone}>{headline.text}</Text>
      </View>
      {status.signedIn === null ? (
        <View style={{ gap: 8 }}>
          {status.stop?.kind === 'signedOut' ? (
            <View testID="online-signed-out" style={{ gap: 6 }}>
              <Text tone="bad">{STOP_TEXTS.signedOut}</Text>
              <Button variant="b" label="Stay signed out" onPress={online.staySignedOut} disabled={status.busy} testID="online-stay-out" />
            </View>
          ) : null}
          <ListRow
            testID="online-sign-in"
            title="Connect"
            subtitle="One save for the phone and the exe"
            onPress={() => setLogin('signIn')}
            disabled={status.busy}
          />
          <ListRow
            testID="online-sign-up"
            title="Create an account"
            subtitle="Email and password; your save is seen by you only"
            onPress={() => setLogin('signUp')}
            disabled={status.busy}
            last
          />
        </View>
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
          {state.kind === 'conflict' ? (
            <View testID="online-conflict" style={{ gap: 6 }}>
              <Text kind="small">
                Online: {state.remote.summary.characters} characters, total level {state.remote.summary.totalBaseLevels}. Nothing is overwritten until you
                choose.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="b" label="Keep online" onPress={() => setConfirmLoad(true)} disabled={status.busy} style={{ flex: 1 }} testID="online-keep-online" />
                <Button
                  variant="b"
                  label="Keep this device's"
                  onPress={() => setOverwrite(state.remote)}
                  disabled={status.busy}
                  style={{ flex: 1 }}
                  testID="online-keep-device"
                />
              </View>
            </View>
          ) : (
            <>
              <Text kind="small" tone="muted">
                {status.lastUploadAtMs === null ? 'Not uploaded from this device yet.' : `Last upload from this device at ${clockText(status.lastUploadAtMs)}.`} Uploads
                by itself every 20 minutes and when you leave the app.
              </Text>
              {paused !== null ? (
                <View testID="online-paused">
                  <Text tone="bad">{paused}</Text>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button variant="b" label="Save online" onPress={() => void save()} disabled={status.busy} style={{ flex: 1 }} testID="online-save" />
                <Button variant="b" label="Load online" onPress={() => setConfirmLoad(true)} disabled={status.busy} style={{ flex: 1 }} testID="online-load" />
              </View>
            </>
          )}
        </View>
      )}
      {status.statusLine !== null ? (
        <View testID="online-status-line" style={{ marginTop: 6 }}>
          <Text kind="small" tone="muted">
            {status.statusLine}
          </Text>
        </View>
      ) : null}
      {note !== null && (note.untilAfter === undefined || note.untilAfter === remote?.revision) ? (
        <View testID="online-note" style={{ marginTop: 6 }}>
          <Text tone={note.tone}>{note.text}</Text>
        </View>
      ) : null}

      <LoginDialog mode={login} online={online} onClose={() => setLogin(null)} onMode={setLogin} />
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
