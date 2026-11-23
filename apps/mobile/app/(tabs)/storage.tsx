import { StorageScreen } from '../../src/screens/storage/StorageScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 4: the shared storage and the shop, in the flat look chosen for lists. */
export default function StorageTab() {
  return (
    <LookScope surface="lists">
      <StorageScreen />
    </LookScope>
  )
}
