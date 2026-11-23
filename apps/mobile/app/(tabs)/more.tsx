import { MoreScreen } from '../../src/screens/more/MoreScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 5: links to the boss and gear pages, save, rates, updates, about and the debug tools, in the flat look chosen for lists. */
export default function MoreTab() {
  return (
    <LookScope surface="lists">
      <MoreScreen />
    </LookScope>
  )
}
