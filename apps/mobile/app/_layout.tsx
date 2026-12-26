import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SaveNotices } from '../src/save/SaveNotices.tsx'
import { ToastHost } from '../src/ui/Toast.tsx'
import { useLocalSave, useSaveStatus } from '../src/save/app-save.ts'
import { LoadingScreen } from '../src/ui/LoadingScreen.tsx'
import { AwayDialog } from '../src/store/AwayDialog.tsx'
import { useGameLoop } from '../src/store/app-loop.ts'
import { useAppUpdate } from '../src/app-update/use-app-update'
import { UpdatePopup } from '../src/app-update/UpdatePopup.tsx'
import { onlineSave, useOnlineSave } from '../src/online/app-online.ts'
import { OnlineOfferDialog } from '../src/screens/more/ConflictDialog.tsx'
import { OnlineStopDialog } from '../src/screens/more/OnlineStopDialog.tsx'
import { useMusic } from '../src/audio/use-music.ts'
import { useSoundCues } from '../src/audio/use-sound-cues.ts'

/**
 * The frame around every screen: no header bar, light status-bar icons on the dark background. The game loop
 * runs from here, whichever screen is open, and the notice about time away shows over any of them.
 */
export default function RootLayout() {
  useGameLoop()
  // After the loop, so that on leaving the app the loop stops first and the game saved is the one it stopped at.
  useLocalSave()
  useAppUpdate()
  // Online save (stage 7): after the local save, so that it starts only once the game on this device is loaded.
  useOnlineSave()
  useMusic()
  useSoundCues()
  const phase = useSaveStatus((status) => status.phase)
  return (
    <>
      <StatusBar style="light" />
      {phase === 'ready' ? <Stack screenOptions={{ headerShown: false }} /> : <LoadingScreen busy={phase === 'loading'} text={phase === 'loading' ? 'Loading save…' : 'Local save needs attention'} />}
      <AwayDialog />
      <SaveNotices />
      <ToastHost />
      <UpdatePopup />
      <OnlineOfferDialog online={onlineSave} />
      <OnlineStopDialog online={onlineSave} />
    </>
  )
}
