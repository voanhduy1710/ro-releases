import { useState } from 'react'
import { View } from 'react-native'
import { saveNow } from '../save/app-save.ts'
import { saveStatus } from '../save/save-status.ts'
import { Popup } from '../ui/Popup.tsx'
import { Text } from '../ui/Text.tsx'
import { Scroller } from '../ui/Scroller.tsx'
// No extension so Metro picks the Android or web implementation.
import { canInstallApk, downloadApk, installApk } from './apk-download'
import { installUpdate } from './install-update.ts'
import { releaseConfig, updateChecker, useUpdateSnapshot } from './use-app-update.ts'

/** Check failures live in More; only an available, undismissed release opens a popup. */
export function UpdatePopup() {
  const snapshot = useUpdateSnapshot()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const update = snapshot.update
  if (!snapshot.offered || update === null) return null
  const dismiss = (): void => { if (!busy) { setProblem(null); void updateChecker.dismiss(update.version) } }
  const install = async (): Promise<void> => {
    setBusy(true)
    setProgress(0)
    setProblem(null)
    try {
      await installUpdate(update, {
        download: (candidate, report) => downloadApk(candidate, releaseConfig, report),
        async save() {
          // An unreadable/newer save is already preserved on disk and must never be overwritten by this build.
          if (saveStatus.getState().phase === 'blocked') return true
          const result = await saveNow()
          return result.kind === 'saved' || result.kind === 'unchanged'
        },
        install: installApk
      }, setProgress)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The update could not be installed. Try again.')
    } finally { setBusy(false) }
  }
  return (
    <Popup visible title={`Update ${update.version}`} onRequestClose={dismiss} buttons={[
      { label: 'Later', onPress: dismiss, disabled: busy },
      { label: busy ? `${Math.floor(progress * 100)}%` : 'Update', onPress: () => void install(), disabled: busy || !canInstallApk }
    ]}>
      <View style={{ gap: 8 }}>
        <Text>{`Version ${update.version} · ${(update.sizeBytes / 1_048_576).toFixed(1)} MB`}</Text>
        <View style={{ height: 160 }}><Scroller><Text>{update.notes.slice(0, 8_000) || 'No release notes.'}</Text></Scroller></View>
        {!canInstallApk ? <Text tone="muted">Install APK updates from the Android app.</Text> : null}
        {busy ? <Text>{`Downloading ${Math.floor(progress * 100)}%…`}</Text> : null}
        {problem !== null ? <Text tone="bad">{problem}</Text> : null}
      </View>
    </Popup>
  )
}
