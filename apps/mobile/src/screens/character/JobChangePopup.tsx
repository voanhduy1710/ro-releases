import { useState } from 'react'
import { View } from 'react-native'
import type { Character, GameData, GameState } from '@ro-idle/game-core'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { useGame } from '../../store/use-game.ts'
import { requirementLines, startCommand } from './job-change-view.ts'
import { NoticeLine, useNotice } from './notice.tsx'

interface Props {
  visible: boolean
  character: Character
  /** The jobs `jobChangeOptions` offers. */
  options: string[]
  data: GameData
  onClose: () => void
}

/**
 * Pick one of the jobs the character's path leads to, see what its quest asks for, then start it. The engine says what
 * is still missing; its words show in the popup.
 */
export function JobChangePopup({ visible, character, options, data, onClose }: Props) {
  const { send, say } = useNotice()
  const [chosen, setChosen] = useState<string | null>(null)
  // Only the slices the requirement lines read (storage, purse, who wears what), not the whole state every frame.
  const account = useGame((store) => store.state.account)
  const characters = useGame((store) => store.state.characters)
  const close = (): void => {
    setChosen(null)
    say(null)
    onClose()
  }
  const change = (): void => {
    if (chosen !== null && send(startCommand(character.id, chosen))) close()
  }
  return (
    <Popup
      visible={visible}
      title="Change job"
      onRequestClose={close}
      buttons={[
        { label: 'Cancel', onPress: close },
        { label: 'Start', onPress: change, disabled: chosen === null }
      ]}
    >
      <Text kind="body" style={{ marginBottom: 8 }}>
        Hand in the items and fee, then {character.name} is away from any party until the wait is over. Job level goes back to 1; skills are kept, and gear the new job cannot wear comes off.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {options.map((job) => (
          <Button key={job} label={data.job(job)?.displayName ?? job} selected={job === chosen} minWidth={96} onPress={() => setChosen(job)} testID={`job-${job}`} />
        ))}
      </View>
      {chosen === null
        ? null
        : requirementLines(character, chosen, { account, characters } as GameState, data).map((line) => (
            <Text key={line} kind="small" tone="muted">
              {line}
            </Text>
          ))}
      <NoticeLine />
    </Popup>
  )
}
