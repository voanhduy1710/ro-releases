import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

/** The frame around every screen: no header bar, light status-bar icons on the dark background. */
export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  )
}
