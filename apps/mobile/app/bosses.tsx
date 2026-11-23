import { BossesScreen } from '../src/screens/party/BossesScreen.tsx'
import { PageFrame } from '../src/ui/PageFrame.tsx'

/** MVP bosses (`/bosses`): the 45 boss timers, watching, and boss hunts. Opened from More. */
export default function BossesRoute() {
  return (
    <PageFrame title="MVP bosses" fallback="/more">
      <BossesScreen />
    </PageFrame>
  )
}
