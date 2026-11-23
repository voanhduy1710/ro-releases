import { useIsFocused, useRouter } from 'expo-router'
import { StorageScreen } from '../../src/screens/storage/StorageScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 4: the shared storage and the shop, in the flat look chosen for lists. A piece opens the Refine and Cards screens from here. */
export default function StorageTab() {
  const router = useRouter()
  // Drops do not redo the storage list while another tab is in front.
  const focused = useIsFocused()
  return (
    <LookScope surface="lists">
      <StorageScreen onOpenRoute={(route) => router.push(route)} focused={focused} />
    </LookScope>
  )
}
