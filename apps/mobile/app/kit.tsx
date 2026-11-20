import { Link } from 'expo-router'
import { View } from 'react-native'
import { KitGallery } from '../src/ui/KitGallery.tsx'
import { Text } from '../src/ui/Text.tsx'

/** Debug → UI kit: every component of the UI kit in both looks. */
export default function KitScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#e9eef8' }}>
      <Link href="/" style={{ padding: 12 }}>
        <Text kind="heading" tone="info">‹ Back</Text>
      </Link>
      <KitGallery />
    </View>
  )
}
