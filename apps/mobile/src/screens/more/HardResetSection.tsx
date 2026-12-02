import { useState } from 'react'
import { useRouter } from 'expo-router'
import { View } from 'react-native'
import { onlineSave, useOnlineStatus } from '../../online/app-online.ts'
import { useSaveStatus } from '../../save/app-save.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'

export function HardResetSection() {
  const router = useRouter()
  const ready = useSaveStatus((status) => status.phase === 'ready' && !status.resetting)
  const onlineBusy = useOnlineStatus((status) => status.busy)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const cancel = (): void => { if (!busy) { setOpen(false); setTyped(''); setProblem(null) } }
  const reset = async (): Promise<void> => {
    if (busy || typed !== 'RESET' || !ready || onlineBusy) return
    setBusy(true)
    setProblem(null)
    try {
      const result = await onlineSave.hardResetLocal()
      if (!result.ok) { setProblem(result.message); return }
      setOpen(false)
      setTyped('')
      router.replace('/create')
    } catch {
      setProblem('The reset could not be completed. Your backup is kept.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Window title="Start over on this device">
      <Text kind="small" tone="muted">Keep a recovery backup, then start a new game on this device.</Text>
      <Button label="Hard reset" danger disabled={!ready || onlineBusy || busy} onPress={() => setOpen(true)} testID="hard-reset" />
      <Popup visible={open} title="Hard reset?" onRequestClose={cancel}>
        <Text>Hard reset? This deletes all characters, parties, storage, zeny and progress on this device and starts a new game. Your online save is not touched.</Text>
        <Text kind="small">A backup is saved first. More → Save → Load Backup can bring this game back. You stay signed in; display settings and the last server rates are kept.</Text>
        <Text>Type RESET to enable Reset.</Text>
        <TextField value={typed} onChangeText={setTyped} accessibilityLabel="Type RESET" testID="hard-reset-text" />
        {problem !== null ? <Text tone="bad">{problem}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button label="Cancel" autoFocus disabled={busy} onPress={cancel} style={{ flex: 1 }} testID="hard-reset-cancel" />
          <Button label={busy ? 'Resetting…' : 'Reset'} danger disabled={busy || typed !== 'RESET' || !ready || onlineBusy} onPress={() => void reset()} style={{ flex: 1 }} testID="hard-reset-confirm" />
        </View>
      </Popup>
    </Window>
  )
}
