import { useLocalSearchParams } from 'expo-router'
import { RefineScreen } from '../src/screens/storage/RefineScreen.tsx'
import { PageFrame } from '../src/ui/PageFrame.tsx'

/** Refine (`/refine?piece=<id>`): opened from a piece in Storage, or from More without a piece (then a list to pick from). */
export default function RefineRoute() {
  const { piece } = useLocalSearchParams<{ piece?: string }>()
  return (
    <PageFrame title="Refine" fallback="/storage">
      <RefineScreen key={piece ?? ''} pieceId={typeof piece === 'string' && piece !== '' ? piece : null} />
    </PageFrame>
  )
}
