import { useRouter } from 'expo-router'
import { StorageScreen } from '../src/screens/storage/StorageScreen.tsx'
import { LookScope } from '../src/ui/look.tsx'
import { useOpenTab } from '../src/ui/open-tab.ts'

/** Inventory is a second view of the account's shared items, never a second saved copy. */
export default function ItemsScreen() {
  const router = useRouter()
  const openTab = useOpenTab()
  // Storage is the tab under this page; Refine and Cards open over it.
  return <LookScope surface="lists"><StorageScreen inventory onOpenRoute={(route) => (route === '/storage' ? openTab(route) : router.push(route))} /></LookScope>
}
