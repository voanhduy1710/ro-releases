import { useState } from 'react'
import { View } from 'react-native'
import { playDemo } from '../../debug/play-demo.ts'
import { gameStore } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'

/**
 * Shown while the account has no character. The button is temporary: it makes a ready-to-fight test character
 * through ordinary commands (the real creation screen is Task 9) and sends it to farm.
 */
export function NoCharacter() {
  const [problem, setProblem] = useState<string | null>(null)
  const create = (): void => {
    const { dispatch } = gameStore.getState()
    const error = playDemo('Tester', dispatch, () => gameStore.getState().state)
    setProblem(error === null ? null : `${error.kind}: ${error.message}`)
  }
  return (
    <View style={{ padding: 12 }}>
      <Window title="No character yet">
        <Text kind="body">There is nobody to watch. Create a character and it will start to fight here.</Text>
        <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <Button label="Create test character" onPress={create} minWidth={180} testID="create-test-character" />
        </View>
        {problem === null ? null : (
          <Text kind="small" tone="bad" style={{ marginTop: 8 }}>
            {problem}
          </Text>
        )}
      </Window>
    </View>
  )
}
