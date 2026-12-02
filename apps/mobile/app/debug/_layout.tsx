import { Redirect, Stack } from 'expo-router'
import { isDevBuild } from '../../src/platform/build-kind.ts'

/** Release builds cannot enter a debug route, even through a deep link. */
export default function DebugLayout() {
  return isDevBuild() ? <Stack screenOptions={{ headerShown: false }} /> : <Redirect href="/more" />
}
