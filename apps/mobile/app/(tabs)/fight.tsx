import { FightScreen } from '../../src/screens/fight/FightScreen.tsx'
import { LookScope } from '../../src/ui/look.tsx'

/** Tab 1: the fight, in the look chosen for the fight surface. */
export default function FightTab() {
  return (
    <LookScope surface="fight">
      <FightScreen />
    </LookScope>
  )
}
