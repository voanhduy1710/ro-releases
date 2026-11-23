import { MapScreen } from '../../src/screens/map/MapScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 2: the map picker, in the flat look chosen for lists. */
export default function PartyTab() {
  return (
    <LookScope surface="lists">
      <MapScreen />
    </LookScope>
  )
}
