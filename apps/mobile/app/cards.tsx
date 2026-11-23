import { useLocalSearchParams } from 'expo-router'
import { CardScreen } from '../src/screens/storage/CardScreen.tsx'
import { PageFrame } from '../src/ui/PageFrame.tsx'

/** Card slotting (`/cards?piece=<id>`): opened from a piece in Storage, or from More without a piece (then a list to pick from). */
export default function CardsRoute() {
  const { piece } = useLocalSearchParams<{ piece?: string }>()
  return (
    <PageFrame title="Cards" fallback="/storage">
      <CardScreen key={piece ?? ''} pieceId={typeof piece === 'string' && piece !== '' ? piece : null} />
    </PageFrame>
  )
}
