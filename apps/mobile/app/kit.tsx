import { Link, Redirect } from 'expo-router'
import { isDevBuild } from '../src/platform/build-kind.ts'
import { View } from 'react-native'
import { KitGallery } from '../src/ui/KitGallery.tsx'
import { Text } from '../src/ui/Text.tsx'

/** Debug → UI kit: every component of the UI kit in both looks. */
export default function KitScreen() {
  if (!isDevBuild()) return <Redirect href="/more" />
  return (
    <View style={{ flex: 1, backgroundColor: '#e9eef8' }}>
      <Link href="/" style={{ padding: 12 }}>
        <Text kind="heading" tone="info">‹ Back</Text>
      </Link>
      <KitGallery />
    </View>
  )
}
