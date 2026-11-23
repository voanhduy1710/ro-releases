import { useState } from 'react'
import { View } from 'react-native'
import type { Character, GameData } from '@ro-idle/game-core'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { NoticeLine, useNotice } from './notice.tsx'

interface Props {
  visible: boolean
  character: Character
  /** The jobs `jobChangeOptions` offers. */
  options: string[]
  data: GameData
  onClose: () => void
}

/** Pick one of the offered jobs, then confirm. The engine refuses anything not on offer; its words show in the popup. */
export function JobChangePopup({ visible, character, options, data, onClose }: Props) {
  const { send, say } = useNotice()
  const [chosen, setChosen] = useState<string | null>(null)
  const close = (): void => {
    setChosen(null)
    say(null)
    onClose()
  }
  const change = (): void => {
    if (chosen !== null && send({ kind: 'changeJob', characterId: character.id, job: chosen })) close()
  }
  return (
    <Popup
      visible={visible}
      title="Change job"
      onRequestClose={close}
      buttons={[
        { label: 'Cancel', onPress: close },
        { label: 'Change', onPress: change, disabled: chosen === null }
      ]}
    >
      <Text kind="body" style={{ marginBottom: 8 }}>
        {character.name} can become one of these now. Job level goes back to 1; skills and points are kept, and gear the new job cannot wear comes off.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {options.map((job) => (
          <Button key={job} label={data.job(job)?.displayName ?? job} selected={job === chosen} minWidth={96} onPress={() => setChosen(job)} testID={`job-${job}`} />
        ))}
      </View>
      <NoticeLine />
    </Popup>
  )
}
