import { PartyTabScreen } from '../../src/screens/party/PartyTabScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 2: the parties (the roster is on the Character tab), in the flat look chosen for lists. */
export default function PartyTab() {
  return (
    <LookScope surface="lists">
      <PartyTabScreen />
    </LookScope>
  )
}
