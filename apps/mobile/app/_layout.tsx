import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { AwayDialog } from '../src/store/AwayDialog.tsx'
import { useGameLoop } from '../src/store/app-loop.ts'

/**
 * The frame around every screen: no header bar, light status-bar icons on the dark background. The game loop
 * runs from here, whichever screen is open, and the notice about time away shows over any of them.
 */
export default function RootLayout() {
  useGameLoop()
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }} />
      <AwayDialog />
    </>
  )
}
