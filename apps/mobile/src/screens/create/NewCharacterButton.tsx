import { useRouter } from 'expo-router'
import { creationProblem } from '@ro-idle/game-core'
import { View } from 'react-native'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'

interface Props {
  /** The button's text; "New character" by default. */
  label?: string
  minWidth?: number
  showReason?: boolean
}

/**
 * The way into character creation, to be mounted wherever a screen offers it (the Character tab, the Fight header).
 * Locked entries explain the missing progression or free slot beside the disabled button.
 */
export function NewCharacterButton({ label = 'New character', minWidth, showReason = true }: Props) {
  const router = useRouter()
  const problem = useGame((store) => creationProblem(store.state))
  return (
    <View>
      <Button label={label} disabled={problem !== null} onPress={() => router.push('/create')} testID="new-character" {...(minWidth !== undefined && { minWidth })} />
      {!showReason || problem === null ? null : <Text kind="small" tone="muted">{problem}</Text>}
    </View>
  )
}
