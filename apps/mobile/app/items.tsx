import { useRouter } from 'expo-router'
import { StorageScreen } from '../src/screens/storage/StorageScreen.tsx'
import { LookScope } from '../src/ui/look.tsx'

/** Inventory is a second view of the account's shared items, never a second saved copy. */
export default function ItemsScreen() {
  const router = useRouter()
  return <LookScope surface="lists"><StorageScreen inventory onOpenRoute={(route) => router.push(route)} /></LookScope>
}
